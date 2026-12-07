import { db } from '@/lib/db';
import {
  buildPreviewUrls,
  extractPreviewSubdomain,
  getIncomingHost,
  getIncomingProto,
  previewStatusPage,
  proxyPreviewRequest,
  TOKEN_PATTERN,
} from '@/lib/preview';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ token: string; path?: string[] }> };

async function handle(req: Request, ctx: Context): Promise<Response> {
  const { token, path } = await ctx.params;

  if (!TOKEN_PATTERN.test(token)) {
    return previewStatusPage(
      'Link preview tidak ditemukan',
      'Format URL preview tidak dikenali atau sudah tidak berlaku.',
      404
    );
  }

  const rawPreviewHost = req.headers.get('x-preview-host');
  const incomingHost = rawPreviewHost || getIncomingHost(req);
  const subMatch = extractPreviewSubdomain(incomingHost);

  // Never execute proxied HTML/JS directly on the main workbench origin: redirect to isolated subdomain
  if (!subMatch || subMatch.token !== token) {
    const urls = buildPreviewUrls(token, req);
    const destBase = urls.localUrl || urls.url;
    const incomingUrl = new URL(req.url);
    const subPath = path?.length ? '/' + path.map(encodeURIComponent).join('/') : '';
    return Response.redirect(`${destBase}${subPath}${incomingUrl.search}`, 302);
  }

  let rows: Record<string, unknown>[];
  try {
    rows = await db()`
      SELECT token, domain, host(ip) AS ip, protocol, expires_at
      FROM workbench_previews
      WHERE token = ${token}
      LIMIT 1
    `;
  } catch {
    return previewStatusPage(
      'Layanan database tidak tersedia',
      'Tidak dapat memverifikasi sesi preview saat ini. Coba beberapa saat lagi.',
      503
    );
  }

  if (!rows.length) {
    return previewStatusPage(
      'Link preview tidak ditemukan',
      'URL preview ini tidak terdaftar atau telah dicabut oleh pemilik workspace.',
      404
    );
  }

  const row = rows[0];
  const expiresAt = new Date(String(row.expires_at));
  if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
    return previewStatusPage(
      'Sesi preview 5 jam telah berakhir',
      'Masa berlaku URL sementara ini sudah habis. Buat link preview baru dari Hosting Workbench bila masih diperlukan.',
      410
    );
  }

  const proto = getIncomingProto(req, subMatch.hostWithPort);
  const previewHost = subMatch.hostWithPort;
  const previewOrigin = `${proto}://${previewHost}`;

  const headerPath = req.headers.get('x-preview-target-path');
  const incomingUrl = new URL(req.url);
  const fallbackPath = (path?.length ? '/' + path.join('/') : '/') + incomingUrl.search;
  const targetPathAndQuery = headerPath || fallbackPath;

  return proxyPreviewRequest(
    req,
    {
      token: String(row.token),
      domain: String(row.domain),
      ip: String(row.ip),
      protocol: 'https',
      expires_at: expiresAt.toISOString(),
    },
    previewOrigin,
    previewHost,
    targetPathAndQuery
  );
}

export const GET = handle;
export const HEAD = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const OPTIONS = handle;
