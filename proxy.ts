import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { extractPreviewSubdomain } from '@/lib/preview';

export function proxy(request: NextRequest) {
  const rawHost = request.headers.get('x-forwarded-host') || request.headers.get('host');
  const match = extractPreviewSubdomain(rawHost);

  if (!match) {
    return NextResponse.next();
  }

  const incomingUrl = new URL(request.url);
  const originalPathAndQuery = `${incomingUrl.pathname || '/'}${incomingUrl.search}`;

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-preview-host', match.hostWithPort);
  requestHeaders.set('x-preview-target-path', originalPathAndQuery);

  const rewritePath =
    incomingUrl.pathname === '/'
      ? `/preview/${match.token}`
      : `/preview/${match.token}${incomingUrl.pathname}`;

  const rewriteUrl = new URL(`${rewritePath}${incomingUrl.search}`, request.url);

  return NextResponse.rewrite(rewriteUrl, {
    request: {
      headers: requestHeaders,
    },
  });
}
