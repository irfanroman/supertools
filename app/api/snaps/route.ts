import {session,validOrigin} from '@/lib/auth';import {db} from '@/lib/db';import {randomUUID} from 'node:crypto';
import {z} from 'zod';

const editSchema=z.object({id:z.uuid(),title:z.string().trim().min(1).max(120),command:z.string().min(1).max(12000).refine(value=>value.trim().length>0),notes:z.string().max(1000).default('')});
export async function PATCH(req:Request){
  const user=await session();
  if(!user)return Response.json({error:'Login diperlukan'},{status:401});
  if(!validOrigin(req))return Response.json({error:'Origin tidak valid'},{status:403});
  try{
    const parsed=editSchema.safeParse(await req.json());
    if(!parsed.success)return Response.json({error:'Isi judul dan command. Batas: judul 120, command 12000, catatan 1000 karakter.'},{status:400});
    const {id,title,command,notes}=parsed.data;
    const rows=await db()`UPDATE workbench_snaps SET title=${title},command=${command},notes=${notes},updated_at=now() WHERE id=${id} AND user_id=${user} RETURNING id,title,command,notes,created_at`;
    if(!rows.length)return Response.json({error:'Snap tidak ditemukan.'},{status:404});
    return Response.json({row:rows[0]});
  }catch{return Response.json({error:'Gagal memperbarui Snap. Coba lagi.'},{status:503})}
}
export async function GET(req:Request){const user=await session();if(!user)return Response.json({error:'Login diperlukan'},{status:401});const q=new URL(req.url).searchParams.get('q')?.trim()||'';try{const rows=q?await db()`SELECT id,title,command,notes,created_at FROM workbench_snaps WHERE user_id=${user} AND (title ILIKE ${'%'+q+'%'} OR command ILIKE ${'%'+q+'%'} OR notes ILIKE ${'%'+q+'%'}) ORDER BY updated_at DESC`:await db()`SELECT id,title,command,notes,created_at FROM workbench_snaps WHERE user_id=${user} ORDER BY updated_at DESC`;return Response.json({rows})}catch{return Response.json({error:'Snap & Shot belum siap di database.'},{status:503})}}
export async function POST(req:Request){const user=await session();if(!user)return Response.json({error:'Login diperlukan'},{status:401});if(!validOrigin(req))return Response.json({error:'Origin tidak valid'},{status:403});try{const body=await req.json();const title=String(body.title||'').trim();const command=String(body.command||'').trim();const notes=String(body.notes||'').trim();if(!title||!command||title.length>120||command.length>12000||notes.length>1000)return Response.json({error:'Isi judul dan command. Batas: judul 120, command 12000, catatan 1000 karakter.'},{status:400});const rows=await db()`INSERT INTO workbench_snaps(id,user_id,title,command,notes) VALUES (${randomUUID()},${user},${title},${command},${notes}) RETURNING id,title,command,notes,created_at`;return Response.json({row:rows[0]},{status:201})}catch{return Response.json({error:'Gagal menyimpan. Pastikan tabel Snap & Shot tersedia.'},{status:503})}}
export async function DELETE(req:Request){const user=await session();if(!user)return Response.json({error:'Login diperlukan'},{status:401});if(!validOrigin(req))return Response.json({error:'Origin tidak valid'},{status:403});const id=new URL(req.url).searchParams.get('id');if(!id)return Response.json({error:'ID diperlukan'},{status:400});await db()`DELETE FROM workbench_snaps WHERE id=${id} AND user_id=${user}`;return Response.json({ok:true})}
