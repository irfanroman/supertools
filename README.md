# PANN / Hosting Workbench

Private Next.js + TypeScript hosting dashboard. Swiss grid, square corners, white/black/lime palette.

## Start

```sh
npm install
npm run dev
```

Open http://localhost:3000. Without credentials, the interface is viewable but all diagnostic APIs stay locked. Close the login overlay to inspect the layout.

## Neon setup

Use a dedicated new Neon project or development branch. Copy `.env.example` to `.env.local`; add the branch connection URL, a random SESSION_SECRET of at least 32 characters, ADMIN_USERNAME, and a password of at least 8 characters. Do not commit this file.

```sh
npm run db:setup
```

Setup creates only `workbench_*` tables and an admin if that username does not already exist. It never resets an existing password. Remove ADMIN_PASSWORD from the environment after initial setup. Login uses scrypt hashes and signed HttpOnly sessions expiring after eight hours. Public signup is disabled. For production team use, session revocation, password recovery and user administration remain follow-up work.

## Features and limits

- DNS: Direct parallel queries to 24 global public DNS resolvers (Google, Cloudflare, Quad9, OpenDNS, Level3, Verisign, Comodo, NextDNS, UltraDNS, Control D, CIRA, DNS.SB, DNS.WATCH, SafeDNS, CleanBrowsing, Gcore, AdGuard, Yandex, APNIC, TWNIC Quad101, HiNet, KT, AliDNS, DNSPod) across A, AAAA, CNAME, MX, TXT, NS, SOA, CAA, and PTR records with no third-party API quota limits.
- WHOIS/RDAP: IANA discovery and registry RDAP over HTTPS. Unsupported ccTLDs return an explicit unavailable result; legacy TCP WHOIS fallback is not implemented.
- TLS: certificate issuer, validity, expiry, hostname/chain authorization, negotiated protocol and cipher. This is not an exhaustive TLS security audit.
- HTTP: status, headers, redirects and time to response headers (not browser page load). Public IP validation and address pinning on every redirect; maximum five redirects, standard HTTP(S) ports only.
- Site preview: pre-propagation DNS-bypass preview via 5-hour random wildcard subdomains (`<token>.previewtools.pann.my.id`, configurable with `PREVIEW_BASE_DOMAIN`). Pins upstream HTTP/HTTPS requests to the specified public server IP with SNI/Host spoofing and HTML/CSS/redirect rewriting. Requires wildcard DNS (`*.previewtools.pann.my.id`) and wildcard TLS certificate pointed to this Next.js deployment.
- cPanel: link to official verification service; no automated license API or invented result.
- History: most recent 30 checks per account, stored in Neon. Full history has no automatic retention policy yet.

## Validation and deployment

```sh
npm run typecheck
npm run build
npm start
```

Deploy on a Node.js host with HTTPS and outbound DNS/TCP access. Edge-only runtimes are unsuitable for the DNS/TLS handlers. Configure DATABASE_URL and SESSION_SECRET in host secrets. Production cookies require HTTPS. `npm start` binds localhost; put a reverse proxy in front or configure the host start command. Database migrations are manual and must target a new project/development branch first.

Neon plugin connection does not automatically inject DATABASE_URL into the application. At creation time the installed Neon plugin was detected, but its database MCP operations were not exposed to this chat.
