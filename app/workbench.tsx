'use client';
import SuperviewResult from './superview-result';
import { useEffect, useRef, useState, FormEvent } from 'react';
import {
  Globe,
  ShieldCheck,
  Activity,
  Monitor,
  Search,
  KeyRound,
  LayoutGrid,
  Clock,
  LogOut,
  Command,
  Plus,
  ExternalLink,
  Copy,
  Download,
  Menu,
  X,
  RefreshCw,
  Trash2,
  Smartphone,
  Sun,
  Moon,
  ChevronDown,
  Check,
} from 'lucide-react';

const dnsTypes: Array<{ value: string; hint: string }> = [
  { value: 'A', hint: 'IPv4' },
  { value: 'AAAA', hint: 'IPv6' },
  { value: 'CNAME', hint: 'Alias' },
  { value: 'MX', hint: 'Mail' },
  { value: 'TXT', hint: 'Text' },
  { value: 'NS', hint: 'Nameserver' },
  { value: 'SOA', hint: 'Authority' },
  { value: 'CAA', hint: 'Cert Auth' },
  { value: 'PTR', hint: 'Reverse' },
];

const tools = [
  {
    id: 'superview',
    name: 'Superview',
    label: 'OVERVIEW',
    description: 'Sekali cek: status domain, A record, hostname IP, dan nameserver aktif.',
    icon: LayoutGrid,
  },
  {
    id: 'dns',
    name: 'DNS propagation',
    label: 'NETWORK',
    description: 'Bandingkan DNS records dari probe di berbagai lokasi dunia.',
    icon: Globe,
  },
  {
    id: 'whois',
    name: 'WHOIS / RDAP',
    label: 'DOMAIN',
    description: 'Telusuri registrasi, nameserver, dan masa aktif domain.',
    icon: Search,
  },
  {
    id: 'ssl',
    name: 'SSL / TLS checker',
    label: 'SECURITY',
    description: 'Periksa sertifikat, masa berlaku, dan protokol TLS.',
    icon: ShieldCheck,
  },
  {
    id: 'http',
    name: 'HTTP inspector',
    label: 'PERFORMANCE',
    description: 'Lihat status HTTP, rantai redirect, dan waktu respons.',
    icon: Activity,
  },
  {
    id: 'preview',
    name: 'Site preview',
    label: 'PREVIEW',
    description: 'Preview domain pada IP server tujuan lewat URL acak 5 jam sebelum propagasi DNS.',
    icon: Monitor,
  },
  {
    id: 'cpanel',
    name: 'cPanel license',
    label: 'LICENSE',
    description: 'Verifikasi lisensi IP server melalui layanan resmi cPanel.',
    icon: KeyRound,
  },
];

type History = { id: string; tool: string; target: string; created_at: string };

type PreviewSession = {
  token: string;
  domain: string;
  ip: string;
  createdAt?: string | null;
  expiresAt: string;
  url: string;
  previewHost: string;
  localUrl: string | null;
};

function formatRemaining(expiresAt: string): string {
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Kedaluwarsa';
  const totalMin = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return hours > 0 ? `${hours}j ${mins}m tersisa` : `${mins}m tersisa`;
}

function ResultSummary({ view, result }: { view: string; result: unknown }) {
  if (view === 'superview') return <SuperviewResult result={result} />;
  const d = (result && typeof result === 'object' ? result : {}) as Record<string, any>;
  const rows: Array<[string, string]> = [];
  const add = (label: string, value: any) => {
    if (value == null || value === '' || (Array.isArray(value) && !value.length)) return;
    const text = Array.isArray(value) ? value.map((x) => typeof x === 'string' ? x : x?.value || x?.ldhName || x?.name || '').filter(Boolean).join(', ') : typeof value === 'object' ? Object.values(value).filter(Boolean).join(' · ') : String(value);
    if (text) rows.push([label, text]);
  };
  if (view === 'whois') {
    const registrar = d.entities?.find((e: any) => e.roles?.includes('registrar'));
    add('Domain Name', d.ldhName || d.domain); add('Registry Domain ID', d.handle);
    add('Registrar', registrar?.vcardArray?.[1]?.find((v: any) => v[0] === 'fn')?.[3]);
    add('Registrar URL', registrar?.links?.map((x: any) => x.href));
    add('Updated Date', d.events?.find((e: any) => /last changed|last update/i.test(e.eventAction))?.eventDate);
    add('Creation Date', d.events?.find((e: any) => /registration/i.test(e.eventAction))?.eventDate);
    add('Registry Expiry Date', d.events?.find((e: any) => /expiration/i.test(e.eventAction))?.eventDate);
    add('Domain Status', d.status); add('Name Server', d.nameservers?.map((n: any) => n.ldhName));
    add('DNSSEC', d.secureDNS?.delegationSigned ? 'Signed' : 'Unsigned');
  } else if (view === 'ssl') {
    add('Domain', d.hostname); add('Certificate', d.authorized ? 'Valid' : `Invalid${d.authorizationError ? ` — ${d.authorizationError}` : ''}`);
    add('Issuer', d.issuer); add('Valid From', d.validFrom); add('Expires', d.validTo); add('Days Remaining', d.daysRemaining);
    add('TLS Protocol', d.protocol); add('Cipher', d.cipher);
  } else if (view === 'http') {
    add('Final URL', d.finalUrl); add('HTTP Status', d.hops?.at(-1)?.status); add('Response Time', d.totalMs == null ? null : `${d.totalMs} ms`);
    add('Redirects', d.hops?.map((h: any) => `${h.status} — ${h.url}`));
  } else {
    add('Status', d.status); add('Result', d.message);
  }
  return <div className="summary-results">{rows.length ? rows.map(([label, value]) => <div className="summary-row" key={label}><span>{label}</span><strong>{value}</strong></div>) : <p className="hint">Data ringkas belum tersedia untuk hasil ini.</p>}</div>;
}

export default function Workbench({
  authenticated,
  configured,
  initialView = 'overview',
}: {
  authenticated: boolean;
  configured: boolean;
  initialView?: string;
}) {
  const [view, setView] = useState(initialView);
  const [target, setTarget] = useState('');
  const [type, setType] = useState('A');
  const [previewDomain, setPreviewDomain] = useState('');
  const [previewIp, setPreviewIp] = useState('');
  const [activePreview, setActivePreview] = useState<PreviewSession | null>(null);
  const [previewList, setPreviewList] = useState<PreviewSession[]>([]);
  const [frameKey, setFrameKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<unknown>(null);
  const [history, setHistory] = useState<History[]>([]);
  const [historyError, setHistoryError] = useState('');
  const [mobile, setMobile] = useState(false);
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [notice, setNotice] = useState('');
  const [showLogin, setShowLogin] = useState(!authenticated);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [typeOpen, setTypeOpen] = useState(false);
  const typeMenuRef = useRef<HTMLDivElement>(null);
  const selected = tools.find((t) => t.id === view);

  async function loadHistory() {
    try {
      const r = await fetch('/api/history');
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setHistory(d.rows);
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : 'Riwayat tidak tersedia');
    }
  }

  async function loadPreviews() {
    try {
      const r = await fetch('/api/preview');
      const d = await r.json();
      if (!r.ok) return;
      setPreviewList(d.rows || []);
    } catch {
      // Ignore background fetch failure
    }
  }

  useEffect(() => {
    try {
      const saved = localStorage.getItem('workbench_theme');
      if (saved === 'dark') {
        setTheme('dark');
        document.documentElement.dataset.theme = 'dark';
      } else {
        setTheme('light');
        delete document.documentElement.dataset.theme;
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (next === 'dark') {
      document.documentElement.dataset.theme = 'dark';
    } else {
      delete document.documentElement.dataset.theme;
    }
    try {
      localStorage.setItem('workbench_theme', next);
    } catch {
      // Ignore storage access errors
    }
  }

  useEffect(() => {
    if (authenticated) {
      loadHistory();
      loadPreviews();
    }
  }, [authenticated]);

  useEffect(() => {
    if (!typeOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (typeMenuRef.current && !typeMenuRef.current.contains(e.target as Node)) {
        setTypeOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTypeOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [typeOpen]);

  useEffect(() => {
    const syncFromUrl = () => {
      const saved = new URLSearchParams(window.location.search).get('tool');
      setView(saved === 'history' || tools.some((tool) => tool.id === saved) ? saved! : 'overview');
    };
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);

  function navigate(id: string) {
    setView(id);
    const url = new URL(window.location.href);
    if (id === 'overview') url.searchParams.delete('tool');
    else url.searchParams.set('tool', id);
    window.history.pushState({}, '', url);
    setResult(null);
    setError('');
    setNotice('');
    setMobile(false);
    if (id === 'preview' && authenticated) {
      loadPreviews();
    }
  }

  async function run(e: FormEvent) {
    e.preventDefault();
    if (!authenticated) {
      setShowLogin(true);
      return;
    }
    setError('');
    setNotice('');
    setBusy(true);
    setResult(null);
    try {
      const r = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool: view, target, type }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setResult(d.result);
      if (!d.historySaved) setNotice('Pemeriksaan selesai, tetapi riwayat gagal disimpan.');
      await loadHistory();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Pemeriksaan gagal');
    } finally {
      setBusy(false);
    }
  }

  async function createPreview(e: FormEvent) {
    e.preventDefault();
    if (!authenticated) {
      setShowLogin(true);
      return;
    }
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const r = await fetch('/api/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: previewDomain,
          ip: previewIp,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      const created: PreviewSession = d.result;
      setActivePreview(created);
      setFrameKey((k) => k + 1);
      if (!d.historySaved) {
        setNotice('Link preview dibuat, tetapi riwayat gagal disimpan.');
      }
      await Promise.all([loadPreviews(), loadHistory()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Preview gagal dibuat');
    } finally {
      setBusy(false);
    }
  }

  async function revokePreview(token: string) {
    setError('');
    setNotice('');
    try {
      const r = await fetch(`/api/preview?token=${encodeURIComponent(token)}`, {
        method: 'DELETE',
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      if (activePreview?.token === token) {
        setActivePreview(null);
      }
      setPreviewList((prev) => prev.filter((item) => item.token !== token));
      setNotice('Link preview telah dicabut.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mencabut preview');
    }
  }

  async function copyText(text: string, label = 'URL preview disalin.') {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(label);
    } catch {
      setNotice('Clipboard tidak tersedia di browser ini.');
    }
  }

  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const f = new FormData(e.currentTarget);
    try {
      const r = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: f.get('username'), password: f.get('password') }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Login gagal');
    } finally {
      setBusy(false);
    }
  }

  function exportResult() {
    const payload = view === 'preview' ? activePreview : result;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${view}-result.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const previewFrameSrc = activePreview ? activePreview.localUrl || activePreview.url : '';

  return (
    <div className="shell">
      <aside className={mobile ? 'sidebar open' : 'sidebar'}>
        <a className="brand" href="/">
          pann<span className="brand-mark">+</span>
          <small>HOSTING WORKBENCH</small>
        </a>
        <div className="workspace">
          <span className="workspace-icon">P</span>
          <div>
            Personal workspace
            <small>PRIVATE ACCESS</small>
          </div>
        </div>
        <p className="nav-label">WORKSPACE</p>
        <button className={'nav ' + (view === 'overview' ? 'active' : '')} onClick={() => navigate('overview')}>
          <LayoutGrid size={18} />
          Overview
        </button>
        <p className="nav-label tools-label">
          TOOLKIT <span>{String(tools.length).padStart(2, '0')}</span>
        </p>
        {tools.map((t) => (
          <button key={t.id} className={'nav ' + (view === t.id ? 'active' : '')} onClick={() => navigate(t.id)}>
            <t.icon size={18} />
            {t.name}
          </button>
        ))}
        <button className={'nav history-link ' + (view === 'history' ? 'active' : '')} onClick={() => navigate('history')}>
          <Clock size={18} />
          Activity history
        </button>
        <div className="sidebar-bottom">
          <div className="private-tag">
            <ShieldCheck size={16} /> PRIVATE WORKSPACE
          </div>
          <p>
            Your infrastructure.
            <br />
            One place to inspect it.
          </p>
          <button
            className="nav"
            onClick={async () => {
              if (authenticated) {
                await fetch('/api/auth', { method: 'DELETE' });
                location.reload();
              } else setShowLogin(true);
            }}
          >
            <LogOut size={17} />
            {authenticated ? 'Sign out' : 'Sign in'}
          </button>
        </div>
      </aside>
      <div className="main">
        <header>
          <button className="menu-toggle" aria-label="Toggle menu" onClick={() => setMobile(!mobile)}>
            <Menu />
          </button>
          <span className="breadcrumb">
            Workspace <span>/</span>{' '}
            <strong>{selected?.name || (view === 'history' ? 'Activity history' : 'Overview')}</strong>
          </span>
          <span className="header-private">
            <span className="square" />
            {authenticated ? 'SESSION ACTIVE' : 'ACCESS LOCKED'}
          </span>
          <button
            type="button"
            className="theme-toggle"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Ganti ke Light mode' : 'Ganti ke Dark mode'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <div className="avatar">P</div>
        </header>
        <main>
          <div className="eyebrow">PANN / HOSTING OPERATIONS</div>
          <div className="page-heading">
            <div>
              <h1>
                {view === 'overview' ? (
                  <>
                    Less guesswork.
                    <br />
                    <span>More clarity.</span>
                  </>
                ) : (
                  selected?.name || 'Activity history'
                )}
              </h1>
              <p>
                {view === 'overview'
                  ? 'Semua yang kamu butuhkan untuk memeriksa domain dan hosting.'
                  : selected?.description || 'Pemeriksaan terakhir di workspace kamu.'}
              </p>
            </div>
            <div className="edition">
              YOUR DAILY
              <br />
              INFRASTRUCTURE
              <br />
              <b>TOOLKIT.</b>
              <span>EST. 2026</span>
            </div>
          </div>
          {view === 'overview' ? (
            <>
              <section className="overview-strip">
                <div>
                  <span>WORKSPACE TOOLS</span>
                  <strong>
                    {String(tools.length).padStart(2, '0')}<small>utilities</small>
                  </strong>
                </div>
                <div>
                  <span>RECENT CHECKS</span>
                  <strong>
                    {authenticated ? String(history.length).padStart(2, '0') : '—'}
                    <small>last 30 records</small>
                  </strong>
                </div>
                <div className="strip-note">
                  <Command size={30} />
                  <p>
                    Built for the work
                    <br />
                    behind the website.
                  </p>
                </div>
              </section>
              <div className="section-title">
                <h2>Your toolkit</h2>
                <span>SELECT A TOOL TO GET STARTED</span>
              </div>
              <section className="tool-grid">
                {tools.map((t) => (
                  <button className="tool-card" key={t.id} onClick={() => navigate(t.id)}>
                    <div className="card-top">
                      <t.icon size={29} strokeWidth={1.4} />
                      <span>{t.label}</span>
                    </div>
                    <h3>{t.name}</h3>
                    <p>{t.description}</p>
                    <div className="card-footer">
                      <span>
                        {t.id === 'cpanel'
                          ? 'OFFICIAL VERIFICATION'
                          : t.id === 'whois'
                            ? 'REGISTRY DATA'
                            : t.id === 'preview'
                              ? '5H RANDOM SUBDOMAIN'
                              : 'OPEN TOOL'}
                      </span>
                      <Plus size={20} />
                    </div>
                  </button>
                ))}
              </section>
            </>
          ) : view === 'history' ? (
            <section className="panel">
              <div className="section-title">
                <h2>Recent activity</h2>
                <button onClick={loadHistory}>Refresh</button>
              </div>
              {historyError && <p className="error">{historyError}</p>}
              {history.length ? (
                history.map((h) => (
                  <button
                    className="history-row"
                    key={h.id}
                    onClick={() => {
                      navigate(h.tool);
                      if (h.tool === 'preview' && h.target.includes(' @ ')) {
                        const [d, ip] = h.target.split(' @ ');
                        setPreviewDomain(d.trim());
                        setPreviewIp(ip.trim());
                      } else {
                        setTarget(h.target);
                      }
                    }}
                  >
                    <b>{h.target}</b>
                    <span>{tools.find((t) => t.id === h.tool)?.name}</span>
                    <time>{new Date(h.created_at).toLocaleString('id-ID')}</time>
                  </button>
                ))
              ) : (
                <div className="empty">
                  <Clock size={32} />
                  <h3>Belum ada pemeriksaan</h3>
                  <p>Jalankan sebuah tool untuk mulai mencatat aktivitas.</p>
                </div>
              )}
            </section>
          ) : view === 'preview' ? (
            <>
              <section className="panel">
                <div className="section-title">
                  <h2>Create 5-hour preview URL</h2>
                  <span>DNS-BYPASS PROXY · 5 HOURS</span>
                </div>
                <form onSubmit={createPreview}>
                  <div className="preview-form-grid">
                    <div>
                      <label htmlFor="preview-domain">Domain name</label>
                      <input
                        id="preview-domain"
                        value={previewDomain}
                        onChange={(e) => setPreviewDomain(e.target.value)}
                        placeholder="example.com"
                        autoCapitalize="none"
                        spellCheck={false}
                        required
                        maxLength={253}
                      />
                    </div>
                    <div>
                      <label htmlFor="preview-ip">Origin server IP</label>
                      <input
                        id="preview-ip"
                        value={previewIp}
                        onChange={(e) => setPreviewIp(e.target.value)}
                        placeholder="203.0.113.10"
                        autoCapitalize="none"
                        spellCheck={false}
                        required
                        maxLength={128}
                      />
                    </div>
                    <div className="preview-submit-col">
                      <button disabled={busy} className="primary">
                        {busy ? 'Creating…' : 'Generate 5h URL'}
                      </button>
                    </div>
                  </div>
                  <p className="hint">
                    Menghasilkan subdomain acak seperti <code>eigasehgijsg.previewtools.pann.my.id</code> yang aktif
                    selama 5 jam dan mengarahkan request langsung ke IP server tujuan sebelum propagasi DNS selesai.
                  </p>
                </form>
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                {notice && <p className="notice">{notice}</p>}
              </section>

              <section className="panel result-panel">
                <div className="section-title">
                  <h2>Live preview</h2>
                  {activePreview && (
                    <div className="result-actions">
                      <button
                        type="button"
                        aria-label="Copy preview URL"
                        onClick={() => copyText(activePreview.url, 'URL preview disalin.')}
                      >
                        <Copy size={17} />
                      </button>
                      <button type="button" aria-label="Download metadata" onClick={exportResult}>
                        <Download size={17} />
                      </button>
                    </div>
                  )}
                </div>

                {busy ? (
                  <div className="empty">
                    <Activity className="pulse" size={35} />
                    <h3>Generating temporary preview…</h3>
                    <p>Menyiapkan subdomain acak 5 jam untuk domain dan IP kamu.</p>
                  </div>
                ) : activePreview ? (
                  <>
                    <div className="preview-link-banner">
                      <div className="preview-link-main">
                        <div className="preview-badge-row">
                          <span className="preview-pill">ACTIVE · {formatRemaining(activePreview.expiresAt)}</span>
                          <span className="preview-target-meta">
                            {activePreview.domain} → {activePreview.ip}
                          </span>
                        </div>
                        <a
                          className="preview-generated-url"
                          href={activePreview.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <span className="proto-muted">https://</span>
                          {activePreview.previewHost}
                          <ExternalLink size={16} />
                        </a>
                        <small className="preview-expiry-note">
                          Kedaluwarsa otomatis pada {new Date(activePreview.expiresAt).toLocaleString('id-ID')}
                          {activePreview.localUrl && (
                            <>
                              {' · '}Mode dev lokal aktif:{' '}
                              <a href={activePreview.localUrl} target="_blank" rel="noreferrer">
                                {activePreview.localUrl}
                              </a>
                            </>
                          )}
                        </small>
                      </div>
                      <div className="preview-link-actions">
                        <button
                          type="button"
                          className="primary"
                          onClick={() => copyText(activePreview.url, 'URL preview disalin ke clipboard.')}
                        >
                          <Copy size={15} /> Copy URL
                        </button>
                        <a
                          className="btn-link"
                          href={activePreview.localUrl || activePreview.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open tab <ExternalLink size={15} />
                        </a>
                        <button
                          type="button"
                          aria-label="Revoke preview"
                          title="Cabut link preview"
                          onClick={() => revokePreview(activePreview.token)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>

                    <div className="preview-bar">
                      <button
                        type="button"
                        className={viewport === 'desktop' ? 'active' : ''}
                        onClick={() => setViewport('desktop')}
                      >
                        <Monitor size={15} /> Desktop
                      </button>
                      <button
                        type="button"
                        className={viewport === 'mobile' ? 'active' : ''}
                        onClick={() => setViewport('mobile')}
                      >
                        <Smartphone size={15} /> Mobile (375px)
                      </button>
                      <button
                        type="button"
                        onClick={() => setFrameKey((k) => k + 1)}
                        title="Muat ulang tampilan preview"
                      >
                        <RefreshCw size={15} /> Reload
                      </button>
                      <span className="preview-bar-host">{activePreview.previewHost}</span>
                    </div>

                    <iframe
                      key={`${activePreview.token}-${frameKey}`}
                      title={`Preview ${activePreview.domain}`}
                      className={'site-frame ' + viewport}
                      sandbox="allow-scripts allow-same-origin allow-forms"
                      referrerPolicy="no-referrer"
                      src={previewFrameSrc}
                    />
                  </>
                ) : (
                  <div className="empty">
                    <Monitor size={35} />
                    <h3>Ready to preview before DNS propagates.</h3>
                    <p>Masukkan nama domain dan IP server di atas untuk membuat URL preview sementara 5 jam.</p>
                  </div>
                )}
              </section>

              {authenticated && (
                <section className="panel">
                  <div className="section-title">
                    <h2>Active 5-hour links</h2>
                    <button type="button" onClick={loadPreviews}>
                      Refresh
                    </button>
                  </div>
                  {previewList.length ? (
                    <div className="preview-session-list">
                      {previewList.map((item) => (
                        <div
                          key={item.token}
                          className={
                            'preview-session-row' + (activePreview?.token === item.token ? ' selected' : '')
                          }
                        >
                          <div className="preview-session-info">
                            <strong>{item.previewHost}</strong>
                            <small>
                              {item.domain} → {item.ip} · {formatRemaining(item.expiresAt)}
                            </small>
                          </div>
                          <div className="preview-session-actions">
                            <button
                              type="button"
                              onClick={() => {
                                setActivePreview(item);
                                setFrameKey((k) => k + 1);
                              }}
                            >
                              Inspect
                            </button>
                            <button type="button" onClick={() => copyText(item.url)}>
                              Copy
                            </button>
                            <a href={item.localUrl || item.url} target="_blank" rel="noreferrer" className="btn-link">
                              Open <ExternalLink size={13} />
                            </a>
                            <button
                              type="button"
                              aria-label="Hapus link"
                              onClick={() => revokePreview(item.token)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="hint" style={{ margin: 0 }}>
                      Belum ada link preview aktif saat ini. Link yang sudah melewati 5 jam otomatis tidak berlaku.
                    </p>
                  )}
                </section>
              )}
            </>
          ) : (
            <>
              <section className="panel">
                <div className="section-title">
                  <h2>{view === 'cpanel' ? 'Official license verification' : 'Start an inspection'}</h2>
                  <span>{selected?.label}</span>
                </div>
                {view === 'cpanel' ? (
                  <div className="cpanel">
                    <KeyRound size={40} />
                    <h3>Periksa lisensi server kamu.</h3>
                    <p>
                      Masukkan IP server di halaman verifikasi resmi cPanel. Hasil dan riwayat lisensi ditampilkan
                      langsung oleh cPanel.
                    </p>
                    <a
                      className="primary inline"
                      href="https://verify.cpanel.net/app/verify"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open cPanel verification <ExternalLink size={16} />
                    </a>
                    <small>Integrasi otomatis belum tersedia di workspace ini.</small>
                  </div>
                ) : (
                  <form onSubmit={run}>
                    <label htmlFor="target">
                      {view === 'http'
                        ? 'Website URL'
                        : view === 'dns' && type === 'PTR'
                          ? 'IP address / PTR hostname'
                          : 'Domain name'}
                    </label>
                    <div className="input-row">
                      <input
                        id="target"
                        value={target}
                        onChange={(e) => setTarget(e.target.value)}
                        placeholder={
                          view === 'http'
                            ? 'https://example.com'
                            : view === 'dns' && type === 'PTR'
                              ? '8.8.8.8 atau 8.8.8.8.in-addr.arpa'
                              : 'example.com'
                        }
                        required
                        maxLength={2048}
                      />
                      {view === 'dns' && (
                        <div className="dns-select" ref={typeMenuRef}>
                          <button
                            type="button"
                            className={'dns-select-trigger' + (typeOpen ? ' open' : '')}
                            aria-label="DNS record type"
                            aria-haspopup="listbox"
                            aria-expanded={typeOpen}
                            onClick={() => setTypeOpen((o) => !o)}
                          >
                            <span>{type}</span>
                            <ChevronDown size={15} className="dns-select-chevron" />
                          </button>
                          {typeOpen && (
                            <div className="dns-select-menu" role="listbox" aria-label="DNS record type options">
                              {dnsTypes.map((opt) => {
                                const active = type === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    role="option"
                                    aria-selected={active}
                                    className={'dns-select-option' + (active ? ' active' : '')}
                                    onClick={() => {
                                      setType(opt.value);
                                      setTypeOpen(false);
                                    }}
                                  >
                                    <b>{opt.value}</b>
                                    <small>{opt.hint}</small>
                                    {active && <Check size={14} />}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                      <button disabled={busy} className="primary">
                        {busy ? 'Checking…' : 'Run check'}
                      </button>
                    </div>
                    <p className="hint">
                      {view === 'dns'
                        ? 'Hingga 25 probe global · lokasi mengikuti probe yang tersedia saat pengecekan.'
                        : view === 'whois'
                          ? 'Data RDAP mengikuti ketersediaan registry. Sebagian ccTLD dan data privat mungkin tidak tersedia.'
                          : 'Hasil diperiksa langsung saat kamu menjalankan tool.'}
                    </p>
                  </form>
                )}
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                {notice && <p className="notice">{notice}</p>}
              </section>
              {view !== 'cpanel' && (
                <section className="panel result-panel">
                  <div className="section-title">
                    <h2>Inspection results</h2>
                    {result !== null && (
                      <div className="result-actions">
                        <button
                          aria-label="Copy result"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(JSON.stringify(result, null, 2));
                              setNotice('Hasil disalin.');
                            } catch {
                              setNotice('Clipboard tidak tersedia; gunakan Download.');
                            }
                          }}
                        >
                          <Copy size={17} />
                        </button>
                        <button aria-label="Download result" onClick={exportResult}>
                          <Download size={17} />
                        </button>
                      </div>
                    )}
                  </div>
                  {busy ? (
                    <div className="empty">
                      <Activity className="pulse" size={35} />
                      <h3>Checking your target…</h3>
                      <p>Menunggu respons jaringan.</p>
                    </div>
                  ) : result !== null ? (
                    <>
                      {view === 'dns' &&
                      typeof result === 'object' &&
                      result !== null &&
                      Array.isArray((result as { results?: unknown[] }).results) ? (
                        <div className="dns-results">
                          {(
                            result as {
                              results: Array<{
                                probe?: {
                                  country?: string;
                                  city?: string;
                                  state?: string;
                                  network?: string;
                                  resolvers?: string[];
                                };
                                result?: {
                                  statusCodeName?: string;
                                  resolver?: string;
                                  answers?: Array<{ value: string }>;
                                  timings?: { total?: number };
                                };
                              }>;
                            }
                          ).results.map((row, i) => {
                            const ok = (row.result?.answers?.length || 0) > 0;
                            const flag = (row.probe?.country || '')
                              .toUpperCase()
                              .replace(/[A-Z]/g, (c) => String.fromCodePoint(127397 + c.charCodeAt(0)));
                            return (
                              <div className="dns-row" key={i}>
                                <span className="dns-flag">{flag || '🌐'}</span>
                                <div className="dns-location">
                                  <strong>
                                    {[row.probe?.city, row.probe?.state].filter(Boolean).join(', ') ||
                                      'Unknown location'}
                                    , {row.probe?.country || '--'}
                                  </strong>
                                  <small>
                                    {row.probe?.network || 'Probe'} ·{' '}
                                    {row.result?.resolver || row.probe?.resolvers?.join(', ') || 'default resolver'}
                                  </small>
                                </div>
                                <div className="dns-answer">
                                  {row.result?.answers?.map((a) => a.value).join(', ') ||
                                    row.result?.statusCodeName ||
                                    'No answer'}
                                </div>
                                <div className={ok ? 'dns-ok' : 'dns-fail'}>{ok ? '✓' : '×'}</div>
                              </div>
                            );
                          })}
                          {(result as { pending?: boolean }).pending && (
                            <p className="hint">
                              Beberapa probe masih berjalan. Jalankan ulang sebentar lagi untuk hasil lengkap.
                            </p>
                          )}
                        </div>
                      ) : <ResultSummary view={view} result={result} />}
                    </>
                  ) : (
                    <div className="empty">
                      <Search size={35} />
                      <h3>Ready when you are.</h3>
                      <p>Masukkan domain atau URL untuk melihat hasil pemeriksaan.</p>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
          <footer>
            <span>PANN — HOSTING WORKBENCH</span>
            <span>PRECISION OVER GUESSWORK.</span>
          </footer>
        </main>
      </div>
      {showLogin && (
        <div className="login-backdrop">
          <section className="login-box">
            <div className="login-art">
              <div className="brand">
                pann<span>+</span>
              </div>
              <span>PRIVATE WORKSPACE</span>
              <h2>
                Everything
                <br />
                under
                <br />
                control.
              </h2>
              <div className="art-grid">
                <span />
                <span />
                <span />
                <span />
              </div>
              <p>Your daily hosting toolkit.</p>
            </div>
            <div className="login-form">
              <div className="eyebrow">WELCOME BACK</div>
              <h2>Sign in.</h2>
              <p>Masuk untuk mengakses hosting tools kamu.</p>
              {!configured && (
                <p className="notice">
                  Konfigurasi database dan akun belum selesai. Tampilan dapat dipreview; tools tetap memerlukan login.
                </p>
              )}
              <form onSubmit={login}>
                <label htmlFor="username">Username</label>
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  minLength={3}
                  maxLength={32}
                  placeholder="admin"
                  required
                />
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Your password"
                  required
                />
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                <button className="primary" disabled={busy || !configured}>
                  {busy ? 'Signing in…' : 'Sign in to workspace'}
                </button>
              </form>
              <small>
                <ShieldCheck size={14} /> Invite only. Hubungi admin untuk akses.
              </small>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
