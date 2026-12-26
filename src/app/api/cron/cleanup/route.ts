import { cleanUp } from '@/server/cleanup';
import { refuseStrangers } from '@/server/http/cron';

/** Called once a day by a scheduler. vercel.json sets that up on Vercel; anywhere else a cron job with curl will do. */
export async function GET(request: Request) {
  return refuseStrangers(request) ?? Response.json(await cleanUp());
}
