import { session, validOrigin } from '@/lib/auth';
import { db } from '@/lib/db';
import { limit } from '@/lib/limit';
import { domain } from '@/lib/network';
import {
  buildPreviewUrls,
  generatePreviewToken,
  PREVIEW_TTL_HOURS,
  PREVIEW_TTL_MS,
  TOKEN_PATTERN,
  validatePublicIp,
} from '@/lib/preview';
import { z } from 'zod';

export const runtime = 'nodejs';

const createSchema = z.object({
  domain: z.string().trim().min(3).max(255),
  ip: z.string().trim().min(3).max(128),
});

export async function GET(req: Request) {
  const user = await session();
  if (!user) return Response.json({ error: 'Login diperlukan' }, { status: 401 });

  try {
    const sql = db();
    const rows = await sql`
      SELECT token, domain, host(ip) AS ip, protocol, created_at, expires_at
      FROM workbench_previews
      WHERE user_id = ${user} AND expires_at > now()
      ORDER BY created_at DESC
      LIMIT 20
    `;

    const items = rows.map((r) => {
      const urls = buildPreviewUrls(String(r.token), req);
      return {
        token: String(r.token),
        domain: String(r.domain),
        ip: String(r.ip),
        createdAt: r.created_at ? new Date(String(r.created_at)).toISOString() : null,
        expiresAt: new Date(String(r.expires_at)).toISOString(),
        url: urls.url,
        previewHost: urls.previewHost,
        localUrl: urls.localUrl,
      };
    });

    return Response.json({ rows: items });
  } catch {
    return Response.json({ error: 'Daftar preview aktif tidak dapat dimuat.' }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const user = await session();
  if (!user) return Response.json({ error: 'Login diperlukan' }, { status: 401 });
  if (!validOrigin(req)) return Response.json({ error: 'Origin tidak valid' }, { status: 403 });

  try {
    const body = await req.json();
    if (body?.action === 'delete') {
      const token = String(body.token || '');
      if (!TOKEN_PATTERN.test(token)) {
        return Response.json({ error: 'Token tidak valid' }, { status: 400 });
      }
      await db()`DELETE FROM workbench_previews WHERE token = ${token} AND user_id = ${user}`;
      return Response.json({ ok: true });
    }

    await limit('preview:' + user, 15);
    const parsed = createSchema.parse(body);
    const host = domain(parsed.domain);
    const { ip } = validatePublicIp(parsed.ip);
    const protocol = 'https';

    const sql = db();
    // Opportunistically clean up expired preview tokens
    await sql`DELETE FROM workbench_previews WHERE expires_at <= now()`.catch(() => null);

    let token = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = generatePreviewToken(12);
      const inserted = await sql`
        INSERT INTO workbench_previews (token, user_id, domain, ip, protocol, expires_at)
        VALUES (${candidate}, ${user}, ${host}, ${ip}, ${protocol}, now() + interval '5 hours')
        ON CONFLICT (token) DO NOTHING
        RETURNING token, expires_at
      `;
      if (inserted.length > 0) {
        token = String(inserted[0].token);
        break;
      }
    }

    if (!token) {
      throw new Error('Gagal membuat token unik. Silakan coba lagi.');
    }

    const expiresAt = new Date(Date.now() + PREVIEW_TTL_MS).toISOString();
    const urls = buildPreviewUrls(token, req);

    const previewPayload = {
      token,
      domain: host,
      ip,
      ttlHours: PREVIEW_TTL_HOURS,
      expiresAt,
      url: urls.url,
      previewHost: urls.previewHost,
      localUrl: urls.localUrl,
    };

    let historySaved = true;
    try {
      await sql`
        INSERT INTO workbench_history (id, user_id, tool, target, result)
        VALUES (${crypto.randomUUID()}, ${user}, 'preview', ${`${host} @ ${ip}`}, ${JSON.stringify(previewPayload)})
      `;
    } catch {
      historySaved = false;
    }

    return Response.json({
      result: previewPayload,
      historySaved,
    });
  } catch (e) {
    const message =
      e instanceof z.ZodError
        ? 'Masukkan domain dan alamat IP publik yang valid.'
        : e instanceof Error
          ? e.message
          : 'Preview gagal dibuat';
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const user = await session();
  if (!user) return Response.json({ error: 'Login diperlukan' }, { status: 401 });
  if (!validOrigin(req)) return Response.json({ error: 'Origin tidak valid' }, { status: 403 });

  const token = new URL(req.url).searchParams.get('token') || '';
  if (!TOKEN_PATTERN.test(token)) {
    return Response.json({ error: 'Token tidak valid' }, { status: 400 });
  }

  try {
    await db()`DELETE FROM workbench_previews WHERE token = ${token} AND user_id = ${user}`;
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: 'Gagal menghapus preview' }, { status: 500 });
  }
}
