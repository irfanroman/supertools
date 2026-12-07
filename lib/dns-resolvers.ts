import { Resolver } from 'node:dns/promises';

export interface DnsProbeMeta {
  ip: string;
  city: string;
  state?: string;
  country: string;
  network: string;
}

export const PUBLIC_DNS_RESOLVERS: DnsProbeMeta[] = [
  { ip: '8.8.8.8', city: 'Mountain View', state: 'CA', country: 'US', network: 'Google Public DNS' },
  { ip: '1.1.1.1', city: 'San Francisco', state: 'CA', country: 'US', network: 'Cloudflare' },
  { ip: '208.67.222.222', city: 'San Jose', state: 'CA', country: 'US', network: 'OpenDNS (Cisco)' },
  { ip: '4.2.2.1', city: 'Monroe', state: 'LA', country: 'US', network: 'Lumen / Level3' },
  { ip: '64.6.64.6', city: 'Reston', state: 'VA', country: 'US', network: 'Verisign' },
  { ip: '8.26.56.26', city: 'Clifton', state: 'NJ', country: 'US', network: 'Comodo Secure DNS' },
  { ip: '45.90.28.0', city: 'Ashburn', state: 'VA', country: 'US', network: 'NextDNS' },
  { ip: '156.154.70.1', city: 'Sterling', state: 'VA', country: 'US', network: 'Neustar UltraDNS' },
  { ip: '76.76.2.0', city: 'Toronto', state: 'ON', country: 'CA', network: 'Control D' },
  { ip: '149.112.121.10', city: 'Ottawa', state: 'ON', country: 'CA', network: 'CIRA Canadian Shield' },
  { ip: '9.9.9.9', city: 'Zurich', country: 'CH', network: 'Quad9' },
  { ip: '185.222.222.222', city: 'Frankfurt', country: 'DE', network: 'DNS.SB' },
  { ip: '84.200.69.80', city: 'Frankfurt', country: 'DE', network: 'DNS.WATCH' },
  { ip: '195.46.39.39', city: 'Amsterdam', country: 'NL', network: 'SafeDNS' },
  { ip: '185.228.168.9', city: 'London', country: 'GB', network: 'CleanBrowsing' },
  { ip: '95.85.95.85', city: 'Luxembourg', country: 'LU', network: 'Gcore DNS' },
  { ip: '94.140.14.14', city: 'Limassol', country: 'CY', network: 'AdGuard DNS' },
  { ip: '77.88.8.8', city: 'Moscow', country: 'RU', network: 'Yandex DNS' },
  { ip: '1.0.0.1', city: 'Sydney', state: 'NSW', country: 'AU', network: 'APNIC / Cloudflare' },
  { ip: '101.101.101.101', city: 'Taipei', country: 'TW', network: 'TWNIC Quad101' },
  { ip: '168.95.1.1', city: 'Taipei', country: 'TW', network: 'HiNet (Chunghwa)' },
  { ip: '168.126.63.1', city: 'Seoul', country: 'KR', network: 'KT Public DNS' },
  { ip: '223.5.5.5', city: 'Hangzhou', country: 'CN', network: 'AliDNS' },
  { ip: '119.29.29.29', city: 'Shenzhen', country: 'CN', network: 'DNSPod (Tencent)' },
];

function mapDnsError(err: unknown): string {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  switch (code) {
    case 'ENOTFOUND':
      return 'NXDOMAIN';
    case 'ENODATA':
      return 'NOERROR (No records)';
    case 'ETIMEOUT':
      return 'TIMEOUT';
    case 'ESERVFAIL':
      return 'SERVFAIL';
    case 'EREFUSED':
      return 'REFUSED';
    case 'ECANCELLED':
      return 'TIMEOUT';
    default:
      return code || 'ERROR';
  }
}

async function resolveRecord(resolver: Resolver, host: string, type: string): Promise<string[]> {
  switch (type) {
    case 'A':
      return resolver.resolve4(host);
    case 'AAAA':
      return resolver.resolve6(host);
    case 'CNAME':
      return resolver.resolveCname(host);
    case 'MX': {
      const mx = await resolver.resolveMx(host);
      return mx
        .sort((a, b) => a.priority - b.priority)
        .map((r) => `${r.priority} ${r.exchange}`);
    }
    case 'TXT': {
      const txt = await resolver.resolveTxt(host);
      return txt.map((chunks) => chunks.join(''));
    }
    case 'NS':
      return resolver.resolveNs(host);
    case 'SOA': {
      const soa = await resolver.resolveSoa(host);
      return [`${soa.nsname} ${soa.hostmaster} ${soa.serial} ${soa.refresh} ${soa.retry} ${soa.expire} ${soa.minttl}`];
    }
    case 'CAA': {
      const caa = await resolver.resolveCaa(host);
      return caa.map((r) => {
        const tagVal = r.issue
          ? `issue "${r.issue}"`
          : r.issuewild
            ? `issuewild "${r.issuewild}"`
            : r.iodef
              ? `iodef "${r.iodef}"`
              : r.contactemail
                ? `contactemail "${r.contactemail}"`
                : r.contactphone
                  ? `contactphone "${r.contactphone}"`
                  : '';
        return `${r.critical} ${tagVal}`.trim();
      });
    }
    case 'PTR':
      return resolver.resolvePtr(host);
    default:
      throw new Error(`Tipe DNS tidak didukung: ${type}`);
  }
}

export async function queryAllPublicResolvers(host: string, type: string) {
  const results = await Promise.all(
    PUBLIC_DNS_RESOLVERS.map(async (probe) => {
      const resolver = new Resolver({ timeout: 2800, tries: 1 });
      resolver.setServers([probe.ip]);
      const started = Date.now();
      let timer: ReturnType<typeof setTimeout> | undefined;

      try {
        const values = await Promise.race<string[]>([
          resolveRecord(resolver, host, type),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              resolver.cancel();
              const timeoutErr = new Error('DNS timeout') as NodeJS.ErrnoException;
              timeoutErr.code = 'ETIMEOUT';
              reject(timeoutErr);
            }, 4000);
          }),
        ]);

        return {
          probe: {
            country: probe.country,
            city: probe.city,
            state: probe.state,
            network: probe.network,
            resolvers: [probe.ip],
          },
          result: {
            statusCodeName: 'NOERROR',
            resolver: probe.ip,
            answers: values.map((value) => ({ value })),
            timings: { total: Date.now() - started },
          },
        };
      } catch (err) {
        return {
          probe: {
            country: probe.country,
            city: probe.city,
            state: probe.state,
            network: probe.network,
            resolvers: [probe.ip],
          },
          result: {
            statusCodeName: mapDnsError(err),
            resolver: probe.ip,
            answers: [] as Array<{ value: string }>,
            timings: { total: Date.now() - started },
          },
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    })
  );

  return {
    domain: host,
    type,
    status: 'finished',
    probeCount: PUBLIC_DNS_RESOLVERS.length,
    results,
    pending: false,
    provider: 'Direct Multi-Resolver',
  };
}
