/** Tries every service in your settings the way the app will use it: npm run check:setup. It leaves nothing behind. */
import './load-env';
import { createTransport } from 'nodemailer';
import { BRAND } from '@/lib/brand';
import { openDatabase } from '@/server/db';
import { loadConfig, resetConfig, type AppConfig } from '@/server/env';
import { stripeClient } from '@/server/payments';
import { checkDatabase, checkPayments, checkStorage, SetupProblem } from '@/server/setup-check';
import { getStorage } from '@/server/storage';

type Outcome = { state: 'OK' | 'PROBLEM' | 'NOT SET'; message: string };

const ok = (message: string): Outcome => ({ state: 'OK', message });
const notSet = (message: string): Outcome => ({ state: 'NOT SET', message });
const problem = (message: string): Outcome => ({ state: 'PROBLEM', message });

// Judge the settings as a public server would, then go on with whatever is there.
let missing: string[] = [];
try {
  loadConfig({ ...process.env, NODE_ENV: 'production', ALLOW_LOCAL_SERVICES: undefined });
} catch (error) {
  missing = (error as Error).message.split('\n').slice(1);
}
process.env.ALLOW_LOCAL_SERVICES = 'true';
resetConfig();
const settings = loadConfig(process.env);
const site = settings.appUrl ?? 'http://localhost:3000';

const CHECKS: [name: string, run: () => Promise<Outcome>][] = [
  ['Address', async () => checkAddress(settings.appUrl)],
  ['Database', () => database(settings.database)],
  ['Storage', () => storage(settings.storage)],
  ['Email', () => email(settings.email)],
  ['Google', async () => google(settings.google)],
  ['Payments', () => payments(settings.stripe)],
  ['Cleanup', async () => (settings.cronSecret ? ok('CRON_SECRET is set. Call /api/cron/cleanup once a day.') : (settings.stripe ? problem : notSet)('CRON_SECRET is missing. Refunds and order emails that fail are never tried again, and unfinished uploads are never tidied up.'))],
  ['Contact', async () => contact()],
  ['Selling', async () => selling(settings)],
];

function checkAddress(appUrl: string | null): Outcome {
  if (!appUrl) return notSet('APP_URL. QR codes and sign-in links need it.');
  const { protocol, hostname } = new URL(appUrl);
  if (hostname === 'localhost') return notSet(`${appUrl} only works on this computer. Guests need a public https address.`);
  if (protocol !== 'https:') return problem(`${appUrl} is not https. Phones only open the camera on https addresses.`);
  return ok(appUrl);
}

async function database(target: AppConfig['database']): Promise<Outcome> {
  if (target.kind === 'embedded') return notSet('DATABASE_URL. The embedded database is for your own computer only.');
  const handle = await openDatabase({ ...target, poolMax: 1 });
  try {
    return ok(`${new URL(target.url).hostname}: ${await checkDatabase(handle.db)}`);
  } finally {
    await handle.close();
  }
}

async function storage(target: AppConfig['storage']): Promise<Outcome> {
  if (target.kind === 'local') {
    return process.env.STORAGE_DRIVER === 'local'
      ? ok(`files on this server, in ${target.dir}. Keep a backup of that folder.`)
      : notSet('S3_BUCKET. Files on disk only work on a single server with a persistent disk.');
  }
  return ok(`${target.bucket}: ${await checkStorage(getStorage(), new URL(site).origin)}`);
}

async function email(target: AppConfig['email']): Promise<Outcome> {
  if (target.kind === 'console') return notSet('RESEND_API_KEY or SMTP_URL. Hosts cannot receive sign-in links.');
  if (target.kind === 'resend') return ok(`Resend, sending as ${target.from}. Sign in once to see an email arrive.`);
  await createTransport(target.url).verify();
  return ok(`${new URL(target.url).hostname} accepts the login, sending as ${target.from}`);
}

function google(target: AppConfig['google']): Outcome {
  if (!target) return notSet('optional. Hosts sign in by email.');
  return ok(`keys set. The redirect address in Google has to be ${site}/api/auth/callback/google`);
}

async function payments(target: AppConfig['stripe']): Promise<Outcome> {
  if (!target) return notSet('STRIPE_SECRET_KEY. Hosts stay on the free plan.');
  if (!target.webhookSecret) return problem('STRIPE_WEBHOOK_SECRET is missing, so payments cannot be confirmed by Stripe.');
  return ok(await checkPayments(stripeClient(), `${site}/api/stripe/webhook`));
}

function contact(): Outcome {
  const unset = ['NEXT_PUBLIC_SUPPORT_EMAIL', 'NEXT_PUBLIC_LEGAL_NAME', 'NEXT_PUBLIC_LEGAL_ADDRESS'].filter((name) => !process.env[name]?.trim());
  return unset.length > 0 ? notSet(`${unset.join(', ')}. Set them before building. Without them, real payments are refused.`) : ok(BRAND.supportEmail);
}

/** What the law wants next to a price. Only the owner, an accountant or a lawyer knows the answers. */
function selling(target: AppConfig): Outcome {
  const unset = ['NEXT_PUBLIC_LEGAL_REGISTRATION', 'NEXT_PUBLIC_SUPPORT_PHONE', 'NEXT_PUBLIC_CONSUMER_MEDIATOR'].filter((name) => !process.env[name]?.trim());
  if (!target.taxNote) unset.unshift('TAX_NOTE (ask your accountant)');
  return unset.length > 0 ? notSet(`${unset.join(', ')}. Buyers in France and most of the EU have to be told.`) : ok(`prices say "${target.taxNote}"`);
}

const states: Record<string, Outcome['state']> = {};
for (const [name, run] of CHECKS) {
  const { state, message } = await run().catch((error: unknown) => problem(explain(error)));
  states[name] = state;
  console.log(`${state.padEnd(8)} ${name.padEnd(9)} ${message}`);
}

function explain(error: unknown): string {
  if (error instanceof SetupProblem) return error.message;
  // Connection errors hide the useful half in `cause`.
  let reason = error;
  while (reason instanceof Error && reason.cause) reason = reason.cause;
  return reason instanceof Error ? reason.message || String((reason as NodeJS.ErrnoException).code) : String(reason);
}

if (missing.length > 0) console.log(`\nA public server will not work until these are fixed:\n${missing.join('\n')}`);
const ready = missing.length === 0 && states.Address === 'OK' && !Object.values(states).includes('PROBLEM');
if (ready) console.log('\nReady to go online.');
process.exitCode = ready ? 0 : 1;
