import { tellHosts } from '@/server/cleanup';
import { refuseStrangers } from '@/server/http/cron';

/** "Your film is ready", and emails that did not go out. Optional: every ten minutes is plenty. The daily clean-up does it too. */
export async function GET(request: Request) {
  const refused = refuseStrangers(request);
  if (refused) return refused;
  await tellHosts();
  return Response.json({ ok: true });
}
