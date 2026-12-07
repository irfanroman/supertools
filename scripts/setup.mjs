import {neon} from '@neondatabase/serverless';import {scryptSync,randomBytes,randomUUID} from 'node:crypto';
if(!process.env.DATABASE_URL||!process.env.ADMIN_USERNAME||! /^[a-zA-Z0-9_.-]{3,32}$/.test(process.env.ADMIN_USERNAME)||!process.env.ADMIN_PASSWORD||process.env.ADMIN_PASSWORD.length<8||!process.env.SESSION_SECRET||process.env.SESSION_SECRET.length<32)throw new Error('Set DATABASE_URL, ADMIN_USERNAME, ADMIN_PASSWORD (8+ characters), SESSION_SECRET (32+ characters).');
const sql=neon(process.env.DATABASE_URL);
await sql`CREATE TABLE IF NOT EXISTS workbench_users (id uuid PRIMARY KEY, email text UNIQUE NOT NULL, password_hash text NOT NULL, created_at timestamptz DEFAULT now())`;
await sql`CREATE TABLE IF NOT EXISTS workbench_history (id uuid PRIMARY KEY, user_id uuid REFERENCES workbench_users(id), tool text NOT NULL, target text NOT NULL, result jsonb NOT NULL, created_at timestamptz DEFAULT now())`;
await sql`CREATE TABLE IF NOT EXISTS workbench_limits (key text PRIMARY KEY, count integer NOT NULL, window_start timestamptz NOT NULL)`;
await sql`CREATE TABLE IF NOT EXISTS workbench_previews (token text PRIMARY KEY, user_id uuid NOT NULL REFERENCES workbench_users(id), domain text NOT NULL, ip inet NOT NULL, protocol text NOT NULL DEFAULT 'https', created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL)`;
await sql`ALTER TABLE workbench_previews ADD COLUMN IF NOT EXISTS protocol text NOT NULL DEFAULT 'https'`;
await sql`ALTER TABLE workbench_previews ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now()`;
await sql`CREATE INDEX IF NOT EXISTS workbench_previews_user_expires_idx ON workbench_previews (user_id, expires_at DESC)`;
const salt=randomBytes(16).toString('hex');const hash=scryptSync(process.env.ADMIN_PASSWORD,salt,64).toString('hex');
await sql`INSERT INTO workbench_users(id,email,password_hash) VALUES (${randomUUID()},${process.env.ADMIN_USERNAME.toLowerCase()},${salt+':'+hash}) ON CONFLICT (email) DO NOTHING`;
console.log('Schema ready; admin account created if it did not exist.');

await sql`CREATE TABLE IF NOT EXISTS workbench_snaps (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES workbench_users(id) ON DELETE CASCADE, title text NOT NULL, command text NOT NULL, notes text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()`;
