import { db } from '@/lib/db';
import { signSession, validOrigin } from '@/lib/auth';
import { limit } from '@/lib/limit';
import { scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

async function clearSessionCookie() {
  (await cookies()).set('workbench_session', '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  });
}

export async function POST(req: Request) {
  try {
    if (!validOrigin(req)) return Response.json({ error: 'Origin tidak valid' }, { status: 403 });
    const body = await req.json();
    if (body?.action === 'logout') {
      await clearSessionCookie();
      return Response.json({ ok: true });
    }
    const { username, password } = body;
    if (
      typeof username !== 'string' ||
      !/^[a-zA-Z0-9_.-]{3,32}$/.test(username) ||
      typeof password !== 'string' ||
      password.length > 256
    ) {
      throw new Error('Input tidak valid');
    }
    await limit('login-global', 30);
    const rows = await db()`SELECT id,password_hash FROM workbench_users WHERE email=${username.toLowerCase()}`;
    const [salt, hash] = (rows[0]?.password_hash || 'dummy:' + '00'.repeat(64)).split(':');
    const actual = scryptSync(password, salt, 64);
    if (!rows[0] || !timingSafeEqual(actual, Buffer.from(hash, 'hex'))) {
      return Response.json({ error: 'Username atau password salah' }, { status: 401 });
    }
    (await cookies()).set('workbench_session', await signSession(rows[0].id), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: 28800,
    });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: 'Login gagal. Periksa konfigurasi atau coba lagi sebentar.' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  if (!validOrigin(req)) return new Response(null, { status: 403 });
  await clearSessionCookie();
  return Response.json({ ok: true });
}
