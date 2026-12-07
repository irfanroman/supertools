import { domain, whoisCheck } from './network';

type Answer = { type: number; data: string; TTL: number };
async function lookup(name: string, type: 'A' | 'NS' | 'PTR') {
  const url = new URL('https://dns.google/resolve');
  url.searchParams.set('name', name);
  url.searchParams.set('type', type);
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Resolver mengembalikan HTTP ${response.status}`);
  const data = await response.json() as { Status: number; Answer?: Answer[] };
  if (data.Status !== 0) throw new Error(data.Status === 3 ? 'Nama DNS tidak ditemukan (NXDOMAIN)' : `DNS gagal (kode ${data.Status})`);
  const code = { A: 1, NS: 2, PTR: 12 }[type];
  return (data.Answer || []).filter(answer => answer.type === code);
}

export async function superviewCheck(input: string) {
  const host = domain(input);
  const [registration, addresses, nameservers] = await Promise.allSettled([
    whoisCheck(host), lookup(host, 'A'), lookup(host, 'NS'),
  ]);
  const message = (reason: unknown) => reason instanceof Error ? reason.message : 'Pemeriksaan tidak tersedia';
  const statuses = registration.status === 'fulfilled' && Array.isArray(registration.value.status)
    ? registration.value.status.filter((value: unknown): value is string => typeof value === 'string') : [];
  const ips = addresses.status === 'fulfilled' ? [...new Set(addresses.value.map(answer => answer.data))] : [];
  const aRecords = await Promise.all(ips.map(async ip => {
    try {
      const reverse = await lookup(`${ip.split('.').reverse().join('.')}.in-addr.arpa`, 'PTR');
      return { ip, hostnames: reverse.map(answer => answer.data.replace(/\.$/, '')), error: null };
    } catch (error) {
      return { ip, hostnames: [], error: message(error) };
    }
  }));
  return {
    domain: host, statuses,
    statusError: registration.status === 'rejected' ? message(registration.reason)
      : statuses.length ? null : registration.value.message || 'Registry tidak menyediakan status domain.',
    aRecords, aError: addresses.status === 'rejected' ? message(addresses.reason) : null,
    nameservers: nameservers.status === 'fulfilled' ? nameservers.value.map(answer => answer.data.replace(/\.$/, '')) : [],
    nameserverError: nameservers.status === 'rejected' ? message(nameservers.reason) : null,
    checkedAt: new Date().toISOString(), resolver: 'Google Public DNS',
  };
}
