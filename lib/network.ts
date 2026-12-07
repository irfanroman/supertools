import dns from 'node:dns/promises';import http from 'node:http';import https from 'node:https';import tls from 'node:tls';import ipaddr from 'ipaddr.js';import {queryAllPublicResolvers} from './dns-resolvers';
export function domain(value:string){const host=new URL(value.includes('://')?value:'https://'+value).hostname;if(!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host))throw new Error('Masukkan domain publik yang valid.');return host.toLowerCase()}
export async function publicAddress(host:string){const addresses=await dns.lookup(host,{all:true});if(!addresses.length||addresses.some(a=>ipaddr.process(a.address).range()!=='unicast'))throw new Error('Alamat internal atau khusus tidak diperbolehkan.');return addresses[0]}
export async function requestUrl(input:string){const url=new URL(input);if(!['http:','https:'].includes(url.protocol)||url.username||url.password||(url.port&&!['80','443'].includes(url.port)))throw new Error('Hanya URL HTTP/HTTPS pada port standar.');const host=url.hostname.replace(/^\[|\]$/g,'');const address=await publicAddress(host);return new Promise<{url:string;status:number;headers:http.IncomingHttpHeaders;ms:number}>((resolve,reject)=>{const start=Date.now();const req=(url.protocol==='https:'?https:http).request(url,{method:'GET',headers:{'User-Agent':'PannWorkbench/1.0',Range:'bytes=0-0'},lookup:(_host,_options,callback)=>callback(null,address.address,address.family)},res=>{const result={url:url.toString(),status:res.statusCode||0,headers:res.headers,ms:Date.now()-start};res.destroy();resolve(result)});req.setTimeout(10000,()=>req.destroy(new Error('Request timeout')));req.on('error',reject);req.end()})}
export async function httpCheck(input:string){let url=input.includes('://')?input:'https://'+input;const hops=[];const seen=new Set();for(let i=0;i<6;i++){if(seen.has(url))throw new Error('Redirect loop terdeteksi.');seen.add(url);const hop=await requestUrl(url);hops.push(hop);if(![301,302,303,307,308].includes(hop.status)||!hop.headers.location)return {hops,totalMs:hops.reduce((s,h)=>s+h.ms,0),finalUrl:hop.url};url=new URL(hop.headers.location,url).toString()}throw new Error('Redirect melebihi 5 kali.');}
export async function sslCheck(input:string){const host=domain(input);const address=await publicAddress(host);return new Promise((resolve,reject)=>{const socket=tls.connect({host:address.address,port:443,servername:host,rejectUnauthorized:false},()=>{const cert=socket.getPeerCertificate();if(!cert.valid_to){socket.destroy();reject(new Error('Sertifikat tidak tersedia'));return}resolve({hostname:host,authorized:socket.authorized,authorizationError:socket.authorizationError||null,protocol:socket.getProtocol(),subject:cert.subject,issuer:cert.issuer,validFrom:cert.valid_from,validTo:cert.valid_to,daysRemaining:Math.floor((Date.parse(cert.valid_to)-Date.now())/86400000),subjectAltName:cert.subjectaltname,cipher:socket.getCipher().name});socket.end()});socket.setTimeout(10000,()=>socket.destroy(new Error('TLS timeout')));socket.on('error',reject)})}
function ptrTarget(input:string){const cleaned=input.trim().replace(/^\[|\]$/g,'');if(ipaddr.isValid(cleaned)){const parsed=ipaddr.process(cleaned);if(parsed.range()!=='unicast')throw new Error('Masukkan alamat IP publik yang valid untuk query PTR.');if(parsed.kind()==='ipv4')return parsed.toString().split('.').reverse().join('.')+'.in-addr.arpa';const hex=parsed.toByteArray().map(b=>b.toString(16).padStart(2,'0')).join('');return hex.split('').reverse().join('.')+'.ip6.arpa'}return domain(input)}
export async function dnsCheck(input:string,type:string){const host=type==='PTR'?ptrTarget(input):domain(input);return queryAllPublicResolvers(host,type)}async function readRdapJson(response:Response,label:string){
 if(!response.ok){
  if(response.status===404 && label==='Registry')throw new Error('Domain tidak ditemukan di registry.');
  if(response.status===429)throw new Error(label+' sedang membatasi permintaan. Coba lagi beberapa saat.');
  throw new Error(label+' tidak tersedia (HTTP '+response.status+'). Coba lagi nanti.');
 }
 let data;
 try{data=JSON.parse(await response.text())}
 catch{throw new Error(label+' mengirim respons yang bukan JSON. Coba lagi nanti.')}
 if(!data || typeof data!=='object' || Array.isArray(data))
  throw new Error(label+' mengirim data yang tidak valid. Coba lagi nanti.');
 return data;
}
export async function whoisCheck(input:string){
 const host=domain(input);
 const headers={Accept:'application/rdap+json, application/json'};
 try{
  const bootstrap=await fetch('https://data.iana.org/rdap/dns.json',{
   headers,signal:AbortSignal.timeout(10000),next:{revalidate:86400}
  });
  const data=await readRdapJson(bootstrap,'Direktori RDAP');
  if(!Array.isArray(data.services))throw new Error('Direktori RDAP mengirim daftar registry yang tidak valid.');
  const service=data.services.find((s:unknown)=>Array.isArray(s) && Array.isArray(s[0]) && s[0].includes(host.split('.').at(-1)!));
  if(!service)return {domain:host,status:'unsupported',message:'Registry TLD ini belum menyediakan RDAP di direktori IANA. WHOIS fallback belum tersedia.'};
  if(!Array.isArray(service[1]) || typeof service[1][0]!=='string')throw new Error('Endpoint registry tidak tersedia di direktori RDAP.');
  const endpoint=new URL('domain/'+encodeURIComponent(host),service[1][0]);
  if(endpoint.protocol!=='https:')throw new Error('Registry tidak menyediakan endpoint HTTPS.');
  const res=await fetch(endpoint,{headers,redirect:'error',signal:AbortSignal.timeout(12000),cache:'no-store'});
  const result=await readRdapJson(res,'Registry');
  if(result.objectClassName!=='domain')throw new Error('Registry tidak mengirim data registrasi domain yang valid.');
  return result;
 }catch(error){
  if(error instanceof Error && ['TimeoutError','AbortError'].includes(error.name))
   throw new Error('Registry RDAP terlalu lama merespons. Coba lagi nanti.');
  if(error instanceof TypeError)throw new Error('Tidak dapat terhubung ke registry RDAP. Coba lagi nanti.');
  throw error;
 }
}
