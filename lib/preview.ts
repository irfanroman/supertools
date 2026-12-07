import { randomInt } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import ipaddr from 'ipaddr.js';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const ALPHANUM = 'abcdefghijklmnopqrstuvwxyz0123456789';

export const TOKEN_PATTERN = /^[a-z][a-z0-9]{9,31}$/;
export const PREVIEW_TTL_HOURS = 5;
export const PREVIEW_TTL_MS = PREVIEW_TTL_HOURS * 60 * 60 * 1000;

export type PreviewProtocol = 'auto' | 'https' | 'http';

export interface PreviewRecord {
  token: string;
  domain: string;
  ip: string;
  protocol: PreviewProtocol;
  created_at?: string;
  expires_at: string;
}

export function getPreviewBaseDomain(): string {
  return (process.env.PREVIEW_BASE_DOMAIN || 'previewtools.pann.my.id')
    .trim()
    .toLowerCase()
    .replace(/^\.+|\.+$/g, '');
}

export function generatePreviewToken(length = 12): string {
  let out = LETTERS[randomInt(0, LETTERS.length)];
  for (let i = 1; i < length; i++) {
    out += ALPHANUM[randomInt(0, ALPHANUM.length)];
  }
  return out;
}

export function validatePublicIp(rawIp: string): { ip: string; family: 4 | 6 } {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, '');
  if (!cleaned || !ipaddr.isValid(cleaned)) {
    throw new Error('Masukkan alamat IPv4 atau IPv6 publik yang valid.');
  }
  const parsed = ipaddr.process(cleaned);
  if (parsed.range() !== 'unicast') {
    throw new Error('Hanya alamat IP publik (unicast) yang diperbolehkan.');
  }
  return {
    ip: parsed.toString(),
    family: parsed.kind() === 'ipv4' ? 4 : 6,
  };
}

export function getIncomingHost(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-host');
  if (forwarded) return forwarded.split(',')[0].trim();
  const host = req.headers.get('host');
  if (host) return host.trim();
  return new URL(req.url).host;
}

export function getIncomingProto(req: Request, hostWithPort: string): 'http' | 'https' {
  const forwarded = req.headers.get('x-forwarded-proto');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim().toLowerCase();
    if (first === 'https' || first === 'http') return first;
  }
  const hostOnly = hostWithPort.replace(/:\d+$/, '').toLowerCase();
  if (hostOnly === 'localhost' || hostOnly.endsWith('.localhost') || hostOnly === '127.0.0.1') {
    return 'http';
  }
  const urlProto = new URL(req.url).protocol;
  return urlProto === 'http:' ? 'http' : 'https';
}

export function extractPreviewSubdomain(rawHost: string | null): {
  token: string;
  hostWithPort: string;
  isLocal: boolean;
} | null {
  if (!rawHost) return null;
  const hostWithPort = rawHost.split(',')[0].trim().toLowerCase();
  const hostOnly = hostWithPort.replace(/:\d+$/, '');
  const baseDomain = getPreviewBaseDomain();

  if (hostOnly.endsWith('.' + baseDomain)) {
    const sub = hostOnly.slice(0, -(baseDomain.length + 1));
    if (!sub.includes('.') && TOKEN_PATTERN.test(sub)) {
      return { token: sub, hostWithPort, isLocal: false };
    }
  }

  if (hostOnly.endsWith('.localhost')) {
    const sub = hostOnly.slice(0, -'.localhost'.length);
    if (!sub.includes('.') && TOKEN_PATTERN.test(sub)) {
      return { token: sub, hostWithPort, isLocal: true };
    }
  }

  return null;
}

export function buildPreviewUrls(token: string, req: Request): {
  url: string;
  previewHost: string;
  localUrl: string | null;
} {
  const baseDomain = getPreviewBaseDomain();
  const previewHost = `${token}.${baseDomain}`;
  const url = `https://${previewHost}`;

  const incomingHost = getIncomingHost(req);
  const hostOnly = incomingHost.replace(/:\d+$/, '').toLowerCase();
  const portMatch = incomingHost.match(/:(\d+)$/);
  const isLocal = hostOnly === 'localhost' || hostOnly === '127.0.0.1' || hostOnly === '[::1]';
  const localUrl = isLocal ? `http://${token}.localhost${portMatch ? ':' + portMatch[1] : ''}` : null;

  return { url, previewHost, localUrl };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function previewStatusPage(title: string, message: string, status: number): Response {
  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="robots" content="noindex,nofollow"/>
<title>${escapeHtml(title)} — PANN Preview</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#f5f5f2;color:#171918;font-family:'DM Sans',system-ui,sans-serif}
  main{max-width:520px;width:100%;background:#fff;border:1px solid #d9dcd6;padding:34px}
  .tag{display:inline-block;background:#d6fa49;font-size:10px;font-weight:700;letter-spacing:1.6px;padding:5px 9px;margin-bottom:18px}
  h1{font-size:26px;letter-spacing:-.8px;margin:0 0 12px}
  p{font-size:14px;line-height:1.7;color:#6d716e;margin:0}
  footer{margin-top:26px;padding-top:14px;border-top:1px solid #d9dcd6;font-size:10px;letter-spacing:1.4px;color:#6d716e;display:flex;justify-content:space-between}
</style>
</head>
<body>
  <main>
    <span class="tag">PANN / SITE PREVIEW · HTTP ${status}</span>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    <footer><span>TEMPORARY DNS-BYPASS PREVIEW</span><span>5H SESSION</span></footer>
  </main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow, noarchive',
    },
  });
}

const HOP_BY_HOP_REQ_HEADERS = new Set([
  'host',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'accept-encoding',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-forwarded-for',
  'x-preview-target-path',
  'x-preview-host',
]);

const STRIP_RES_HEADERS = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'content-length',
  'content-encoding',
  'strict-transport-security',
  'x-frame-options',
  'alt-svc',
  'set-cookie',
  'location',
  'content-security-policy',
  'content-security-policy-report-only',
]);

const MAX_REQ_BODY_BYTES = 5 * 1024 * 1024;
const MAX_RES_BODY_BYTES = 25 * 1024 * 1024;
const MAX_REWRITE_TEXT_BYTES = 8 * 1024 * 1024;

interface UpstreamResult {
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

function requestUpstream(options: {
  scheme: 'http:' | 'https:';
  ip: string;
  hostHeader: string;
  method: string;
  pathAndQuery: string;
  headers: Record<string, string>;
  body: Buffer | null;
  timeoutMs?: number;
}): Promise<UpstreamResult> {
  const { scheme, ip, hostHeader, method, pathAndQuery, headers, body, timeoutMs = 15000 } = options;
  const isHttps = scheme === 'https:';
  const reqHeaders: Record<string, string | number> = {
    ...headers,
    host: hostHeader,
    'accept-encoding': 'gzip, deflate, br',
    'x-forwarded-host': hostHeader,
    'x-forwarded-proto': isHttps ? 'https' : 'http',
  };
  if (body && body.length > 0) {
    reqHeaders['content-length'] = body.length;
  }

  return new Promise((resolve, reject) => {
    const client = isHttps ? https : http;
    const upstream = client.request(
      {
        hostname: ip,
        port: isHttps ? 443 : 80,
        path: pathAndQuery,
        method,
        headers: reqHeaders,
        ...(isHttps ? { servername: hostHeader, rejectUnauthorized: false } : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > MAX_RES_BODY_BYTES) {
            upstream.destroy(new Error('Ukuran respons melebihi batas maksimum preview (25 MB).'));
            return;
          }
          chunks.push(Buffer.from(chunk));
        });
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 502,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
        res.on('error', reject);
      }
    );

    upstream.setTimeout(timeoutMs, () => {
      upstream.destroy(new Error('Upstream timeout'));
    });
    upstream.on('error', reject);

    if (body && body.length > 0) {
      upstream.write(body);
    }
    upstream.end();
  });
}

function decompressBody(body: Buffer, encoding: string | undefined): { data: Buffer; decompressed: boolean } {
  if (!encoding || body.length === 0) return { data: body, decompressed: true };
  const enc = encoding.toLowerCase().trim();
  try {
    if (enc === 'gzip' || enc === 'x-gzip') return { data: zlib.gunzipSync(body), decompressed: true };
    if (enc === 'deflate') return { data: zlib.inflateSync(body), decompressed: true };
    if (enc === 'br') return { data: zlib.brotliDecompressSync(body), decompressed: true };
    if (enc === 'identity') return { data: body, decompressed: true };
  } catch {
    return { data: body, decompressed: false };
  }
  return { data: body, decompressed: false };
}

function rewriteBodyUrls(text: string, bareDomain: string, previewOrigin: string, previewHost: string): string {
  const escapedDomain = bareDomain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const directRegex = new RegExp(`https?:\\/\\/(?:www\\.)?${escapedDomain}(?=[/:?"'#\\s<>)\\]]|$)`, 'gi');
  const jsonEscapedRegex = new RegExp(`https?:\\\\\\/\\\\\\/(?:www\\.)?${escapedDomain}(?=(?:\\\\\\/|:|\\?|"|'|\\s|$))`, 'gi');
  const protoRelRegex = new RegExp(`([="'(,\\s])\\/\\/(?:www\\.)?${escapedDomain}(?=[/:?"'#\\s<>)\\]]|$)`, 'gi');

  const escapedOrigin = previewOrigin.replace(/\//g, '\\/');
  return text
    .replace(directRegex, previewOrigin)
    .replace(jsonEscapedRegex, escapedOrigin)
    .replace(protoRelRegex, `$1//${previewHost}`);
}

export async function proxyPreviewRequest(
  req: Request,
  record: PreviewRecord,
  previewOrigin: string,
  previewHost: string,
  targetPathAndQuery: string
): Promise<Response> {
  let ipInfo: { ip: string; family: 4 | 6 };
  try {
    ipInfo = validatePublicIp(record.ip);
  } catch {
    return previewStatusPage('Target IP tidak valid', 'Alamat IP pada sesi preview ini bukan IP publik yang valid.', 400);
  }

  const method = req.method.toUpperCase();
  let reqBody: Buffer | null = null;
  if (method !== 'GET' && method !== 'HEAD') {
    const ab = await req.arrayBuffer();
    if (ab.byteLength > MAX_REQ_BODY_BYTES) {
      return previewStatusPage('Payload terlalu besar', 'Ukuran request melebihi batas maksimum preview (5 MB).', 413);
    }
    reqBody = Buffer.from(ab);
  }

  const forwardedHeaders: Record<string, string> = {};
  req.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!HOP_BY_HOP_REQ_HEADERS.has(lower)) {
      forwardedHeaders[lower] = value;
    }
  });
  if (!forwardedHeaders['user-agent']) {
    forwardedHeaders['user-agent'] = 'Mozilla/5.0 (compatible; PANN-Preview/1.0)';
  }

  const primaryDomain = record.domain.toLowerCase();
  const bareDomain = primaryDomain.startsWith('www.') ? primaryDomain.slice(4) : primaryDomain;
  const sameSiteHosts = new Set([bareDomain, `www.${bareDomain}`]);

  // Rewrite Origin / Referer if browser sent the preview origin so upstream CSRF checks pass
  if (forwardedHeaders['origin']) {
    forwardedHeaders['origin'] = forwardedHeaders['origin'].replace(previewHost, primaryDomain);
  }
  if (forwardedHeaders['referer']) {
    forwardedHeaders['referer'] = forwardedHeaders['referer'].replace(previewHost, primaryDomain);
  }

  let currentScheme: 'http:' | 'https:' = 'https:';
  let currentHost = primaryDomain;
  const currentPath = targetPathAndQuery.startsWith('/') ? targetPathAndQuery : '/' + targetPathAndQuery;

  let upstream: UpstreamResult | null = null;

  for (let hop = 0; hop < 3; hop++) {
    try {
      upstream = await requestUpstream({
        scheme: currentScheme,
        ip: ipInfo.ip,
        hostHeader: currentHost,
        method,
        pathAndQuery: currentPath,
        headers: forwardedHeaders,
        body: reqBody,
        timeoutMs: 15000,
      });
    } catch {
      return previewStatusPage(
        'Website tidak merespons',
        `Server pada IP ${ipInfo.ip} gagal merespons permintaan HTTPS (:443) untuk ${currentHost}.`,
        502
      );
    }

    const isRedirect = [301, 302, 303, 307, 308].includes(upstream.statusCode);
    const rawLocation = upstream.headers.location;
    if (isRedirect && typeof rawLocation === 'string') {
      try {
        const locUrl = new URL(rawLocation, `${currentScheme}//${currentHost}${currentPath}`);
        const locHost = locUrl.hostname.toLowerCase();
        const locPath = (locUrl.pathname || '/') + locUrl.search;
        const canFollowMethod = method === 'GET' || method === 'HEAD' || upstream.statusCode === 307 || upstream.statusCode === 308;

        if (
          canFollowMethod &&
          sameSiteHosts.has(locHost) &&
          (locUrl.protocol === 'http:' || locUrl.protocol === 'https:') &&
          locPath === currentPath &&
          (locUrl.protocol !== currentScheme || locHost !== currentHost)
        ) {
          currentScheme = locUrl.protocol;
          currentHost = locHost;
          continue;
        }
      } catch {
        // Leave malformed Location to normal response handling below
      }
    }
    break;
  }

  if (!upstream) {
    return previewStatusPage('Preview gagal dimuat', 'Tidak ada respons dari server tujuan.', 502);
  }

  const outHeaders = new Headers();
  const isPreviewHttp = previewOrigin.startsWith('http://');

  for (const [key, value] of Object.entries(upstream.headers)) {
    const lower = key.toLowerCase();
    if (value === undefined || STRIP_RES_HEADERS.has(lower)) continue;
    outHeaders.set(lower, Array.isArray(value) ? value.join(', ') : value);
  }

  // Rewrite upstream Location header if pointing to the previewed domain
  if (typeof upstream.headers.location === 'string') {
    try {
      const locUrl = new URL(upstream.headers.location, `${currentScheme}//${currentHost}${currentPath}`);
      if (sameSiteHosts.has(locUrl.hostname.toLowerCase()) && (locUrl.protocol === 'http:' || locUrl.protocol === 'https:')) {
        outHeaders.set('location', `${previewOrigin}${locUrl.pathname || '/'}${locUrl.search}${locUrl.hash}`);
      } else {
        outHeaders.set('location', upstream.headers.location);
      }
    } catch {
      outHeaders.set('location', upstream.headers.location);
    }
  }

  // Forward Set-Cookie headers stripped of Domain attribute so cookies work on isolated subdomain
  const setCookies = upstream.headers['set-cookie'];
  if (Array.isArray(setCookies)) {
    for (const cookie of setCookies) {
      let cleaned = cookie.replace(/;\s*domain=[^;]*/gi, '');
      if (isPreviewHttp) {
        cleaned = cleaned.replace(/;\s*secure\b/gi, '').replace(/;\s*samesite=none\b/gi, '; SameSite=Lax');
      }
      outHeaders.append('set-cookie', cleaned);
    }
  }

  // Strip frame-ancestors (and upgrade-insecure-requests on local HTTP) from upstream CSP
  const rawCsp = upstream.headers['content-security-policy'];
  if (typeof rawCsp === 'string') {
    let cleanedCsp = rawCsp.replace(/frame-ancestors\s+[^;]+;?/gi, '');
    if (isPreviewHttp) {
      cleanedCsp = cleanedCsp.replace(/upgrade-insecure-requests\s*;?/gi, '');
    }
    cleanedCsp = cleanedCsp.trim();
    if (cleanedCsp) outHeaders.set('content-security-policy', cleanedCsp);
  }

  outHeaders.set('x-robots-tag', 'noindex, nofollow, noarchive');

  if (method === 'HEAD' || upstream.statusCode === 204 || upstream.statusCode === 304) {
    return new Response(null, { status: upstream.statusCode, headers: outHeaders });
  }

  const contentType = String(upstream.headers['content-type'] || '').toLowerCase();
  const isRewritableText =
    contentType.includes('text/html') ||
    contentType.includes('text/css') ||
    contentType.includes('javascript') ||
    contentType.includes('application/json');

  const rawEncoding = typeof upstream.headers['content-encoding'] === 'string' ? upstream.headers['content-encoding'] : undefined;

  if (isRewritableText) {
    const { data, decompressed } = decompressBody(upstream.body, rawEncoding);
    if (!decompressed && rawEncoding) {
      outHeaders.set('content-encoding', rawEncoding);
      return new Response(new Uint8Array(upstream.body), { status: upstream.statusCode, headers: outHeaders });
    }
    if (data.length <= MAX_REWRITE_TEXT_BYTES) {
      const rewritten = rewriteBodyUrls(data.toString('utf8'), bareDomain, previewOrigin, previewHost);
      return new Response(rewritten, { status: upstream.statusCode, headers: outHeaders });
    }
    return new Response(new Uint8Array(data), { status: upstream.statusCode, headers: outHeaders });
  }

  if (rawEncoding) {
    outHeaders.set('content-encoding', rawEncoding);
  }
  return new Response(new Uint8Array(upstream.body), { status: upstream.statusCode, headers: outHeaders });
}
