'use client';

import { useEffect, useMemo, useState, FormEvent } from 'react';
import { Check, Copy, Plus, Search, Trash2, Terminal, Loader2, X, Pencil, Save, ChevronLeft, ChevronRight } from 'lucide-react';

type Snap = { id: string; title: string; command: string; notes: string; created_at: string };

export default function SnapShot() {
  const [rows, setRows] = useState<Snap[]>([]);
  const [title, setTitle] = useState('');
  const [command, setCommand] = useState('');
  const [notes, setNotes] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState('');
  const [confirmDelete, setConfirmDelete] = useState('');
  const [copied, setCopied] = useState('');
  const [notice, setNotice] = useState('');
  const [editingId, setEditingId] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/snaps', { signal: controller.signal })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error); return data; })
      .then(data => setRows(data.rows))
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Gagal memuat command.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(''), 2000); return () => clearTimeout(timer); }, [copied]);
  const matches = useMemo(() => rows.filter(row => `${row.title}\n${row.command}\n${row.notes}`.toLowerCase().includes(query.trim().toLowerCase())), [rows, query]);
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, pages);
  const visibleRows = matches.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  useEffect(() => { setPage(previous => Math.min(previous, pages)); }, [pages]);

  function resetEditor() { setEditingId(''); setTitle(''); setCommand(''); setNotes(''); }
  function edit(row: Snap) {
    if (saving) return;
    setEditingId(row.id); setTitle(row.title); setCommand(row.command); setNotes(row.notes);
    setError(''); setNotice(''); setConfirmDelete('');
    document.getElementById('snap-title')?.focus();
    document.getElementById('snap-editor')?.scrollIntoView({ block: 'start', behavior: 'auto' });
  }

  async function add(event: FormEvent) {
    event.preventDefault(); if (saving) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/snaps', { method: editingId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: editingId || undefined, title, command, notes }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setRows(previous => [data.row, ...previous.filter(row => row.id !== data.row.id)]);
      setNotice(editingId ? 'Snap berhasil diperbarui.' : 'Snap berhasil disimpan.');
      resetEditor(); setQuery(''); setPage(1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Gagal menyimpan command.'); }
    finally { setSaving(false); }
  }

  async function remove(id: string) {
    setDeleting(id); setError('');
    try {
      const response = await fetch('/api/snaps?id=' + encodeURIComponent(id), { method: 'DELETE' });
      if (!response.ok) throw new Error('Gagal menghapus Snap. Coba lagi.');
      setRows(previous => previous.filter(row => row.id !== id)); setConfirmDelete(''); setNotice('Snap dihapus.');
      if (editingId === id) resetEditor();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Gagal menghapus Snap.'); }
    finally { setDeleting(''); }
  }

  async function copy(row: Snap) {
    try { await navigator.clipboard.writeText(row.command); setCopied(row.id); }
    catch { setError('Clipboard tidak tersedia. Pilih teks command lalu salin secara manual.'); }
  }

  return <div className="snap-section">
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="snap-notice" role="status"><Check size={16} />{notice}</p>}
    <div className="snap-layout">
      <section className="panel snap-editor" id="snap-editor">
        <div className="snap-heading"><div className="snap-heading-icon">{editingId ? <Pencil size={22} /> : <Plus size={22} />}</div><div><h2>{editingId ? 'Edit Snap' : 'Add Snap'}</h2><p>{editingId ? 'Perbarui judul, command, atau catatan Snap ini.' : 'Simpan command yang sering kamu pakai.'}</p></div></div>
        <form onSubmit={add} className="snap-form">
          <div className="snap-field"><label htmlFor="snap-title">Nama Snap</label><input id="snap-title" value={title} onChange={event => setTitle(event.target.value)} placeholder="Tulis Judul Command" maxLength={120} required /></div>
          <div className="snap-field"><label htmlFor="snap-command">Command <span>WAJIB</span></label><textarea id="snap-command" className="snap-command-input" value={command} onChange={event => setCommand(event.target.value)} placeholder="Tulis Command Disini" rows={6} maxLength={12000} spellCheck={false} autoCapitalize="off" required /><small>Paste satu command atau beberapa baris sekaligus.</small></div>
          <div className="snap-field"><label htmlFor="snap-notes">Notes <span>OPSIONAL</span></label><textarea id="snap-notes" value={notes} onChange={event => setNotes(event.target.value)} placeholder="Kapan dipakai atau apa yang perlu diperhatikan…" rows={3} maxLength={1000} /></div>
          <div className="snap-editor-actions"><button className="primary snap-save" disabled={saving || loading || !title.trim() || !command.trim()}>{saving ? <Loader2 size={17} className="snap-spin" /> : editingId ? <Save size={17} /> : <Plus size={17} />}{saving ? 'Menyimpan…' : editingId ? 'Save changes' : 'Save Snap'}</button>{editingId && <button type="button" disabled={saving} onClick={resetEditor}>Batal edit</button>}</div>
        </form>
      </section>
      <section className="snap-library" aria-labelledby="snap-library-title">
        <div className="snap-library-heading"><div><span className="snap-kicker">YOUR COMMAND LIBRARY</span><h2 id="snap-library-title">Saved Snaps <span className="snap-count">{rows.length}</span></h2></div><Terminal size={24} strokeWidth={1.5} /></div>
        <div className="snap-search"><Search size={18} aria-hidden="true" /><input aria-label="Cari Snap" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} placeholder="Cari nama, command, atau notes…" />{query && <button aria-label="Hapus pencarian" onClick={() => { setQuery(''); setPage(1); }}><X size={16} /></button>}</div>
        <div className="snap-list" aria-busy={loading}>
          {loading ? <div className="snap-empty"><Loader2 size={28} className="snap-spin" /><h3>Memuat Snaps…</h3></div> : matches.length ? visibleRows.map(row => <article className="snap-card" key={row.id}>
            <div className="snap-card-top"><div className="snap-card-title"><Terminal size={18} /><h3>{row.title}</h3></div><div className="snap-row-actions"><button className="snap-edit" aria-label={`Edit ${row.title}`} disabled={saving || !!deleting} onClick={() => edit(row)}><Pencil size={15} />Edit</button><button className="snap-delete" aria-label={`Hapus ${row.title}`} disabled={saving || !!deleting} onClick={() => setConfirmDelete(row.id)}><Trash2 size={16} /></button></div></div>
            {row.notes && <p className="snap-notes">{row.notes}</p>}
            <pre className="snap-code"><code>{row.command}</code></pre>
            <div className="snap-card-footer"><span>{row.command.split('\n').length} baris</span><button className={'snap-copy' + (copied === row.id ? ' copied' : '')} onClick={() => copy(row)}>{copied === row.id ? <Check size={16} /> : <Copy size={16} />}{copied === row.id ? 'Copied!' : 'Copy command'}</button></div>
            {confirmDelete === row.id && <div className="snap-confirm"><span>Hapus Snap ini?</span><button disabled={!!deleting} onClick={() => setConfirmDelete('')}>Batal</button><button className="snap-confirm-delete" disabled={!!deleting} onClick={() => remove(row.id)}>{deleting === row.id ? 'Menghapus…' : 'Hapus'}</button></div>}
          </article>) : <div className="snap-empty"><Terminal size={32} /><h3>{query ? 'Snap tidak ditemukan' : 'Command favoritmu, satu tempat.'}</h3><p>{query ? 'Coba kata lain atau kosongkan pencarian.' : 'Tambahkan Snap pertama untuk disk usage, inode, traffic, atau pengecekan lainnya.'}</p>{query && <button onClick={() => { setQuery(''); setPage(1); }}>Reset pencarian</button>}</div>}
        </div>
        <nav className="snap-pagination" aria-label="Halaman Snap">
          <label htmlFor="snap-page-size">Per halaman <select id="snap-page-size" value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }}>{[5,10,15,20].map(size => <option key={size} value={size}>{size}</option>)}</select></label>
          <span className="snap-page-range" role="status">{matches.length ? `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, matches.length)} dari ${matches.length}` : '0 Snap'}</span>
          <div className="snap-page-controls"><button disabled={loading || currentPage === 1} aria-label="Halaman sebelumnya" onClick={() => setPage(currentPage - 1)}><ChevronLeft size={18} /></button><span>{currentPage} / {pages}</span><button disabled={loading || currentPage === pages} aria-label="Halaman berikutnya" onClick={() => setPage(currentPage + 1)}><ChevronRight size={18} /></button></div>
        </nav>
      </section>
    </div>
  </div>;
}
