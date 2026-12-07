import type { superviewCheck } from '@/lib/superview';
type Result = Awaited<ReturnType<typeof superviewCheck>>;

export default function SuperviewResult({ result }: { result: unknown }) {
  const data = result as Result;
  return <div className="superview-results">
    <div className="section-title"><h2>{data.domain}</h2><span>DOMAIN OVERVIEW</span></div>
    <dl className="summary-results">
      <div className="summary-row"><dt>Domain Status</dt><dd>{data.statuses.length ? data.statuses.join(' · ') : data.statusError || 'Tidak tersedia'}</dd></div>
      <div className="summary-row"><dt>Current Nameserver</dt><dd>{data.nameservers.length ? data.nameservers.map(ns => <div key={ns}>{ns}</div>) : data.nameserverError || 'Tidak ada NS record untuk nama ini.'}</dd></div>
    </dl>
    <h3>A Record &amp; Hostname</h3>
    <div className="superview-addresses">
      <div className="superview-address header"><span>IPv4 ADDRESS</span><span>HOSTNAME (PTR)</span></div>
      {data.aRecords.map(row => <div className="superview-address" key={row.ip}><strong>{row.ip}</strong><div>{row.hostnames.length ? row.hostnames.map(name => <div key={name}>{name}</div>) : <span className="hint">{row.error || 'PTR tidak tersedia'}</span>}</div></div>)}
      {!data.aRecords.length && <p className="hint">{data.aError || 'Tidak ada A record untuk domain ini.'}</p>}
    </div>
    <p className="hint">DNS: {data.resolver}. Status domain: registry RDAP. Hostname berasal dari reverse DNS (PTR) dan tidak selalu tersedia. Status transfer prohibited adalah pembatasan transfer domain, bukan tanda website mati.</p>
  </div>;
}
