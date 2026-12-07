import { session } from '@/lib/auth';
import Workbench from './workbench';

const VALID_VIEWS = new Set(['overview', 'snap-shot', 'superview', 'dns', 'whois', 'ssl', 'http', 'preview', 'cpanel']);

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tool?: string | string[] }>;
}) {
  const [user, params] = await Promise.all([session(), searchParams]);
  const rawTool = Array.isArray(params.tool) ? params.tool[0] : params.tool;
  const initialView = rawTool && VALID_VIEWS.has(rawTool) ? rawTool : 'overview';
  return (
    <Workbench
      authenticated={!!user}
      configured={!!process.env.DATABASE_URL && !!process.env.SESSION_SECRET}
      initialView={initialView}
    />
  );
}
