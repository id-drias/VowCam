import 'server-only';
import { APIError, betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { magicLink } from 'better-auth/plugins/magic-link';
import { buyerLocaleFrom, isBuyerLocale, type BuyerLocale } from '@/i18n/buyer';
import { BRAND } from '@/lib/brand';
import { getDb, schema, type Database } from '@/server/db';
import { sendEmail } from '@/server/email';
import { rememberSignInLink } from '@/server/email/dev-mailbox';
import { signInEmail } from '@/server/email/templates';
import { config } from '@/server/env';
import { clientNetwork } from '@/server/http/responses';
import { rateLimit } from '@/server/rate-limit';

const DAY = 24 * 60 * 60;
export const SIGN_IN_LINK_MINUTES = 15;

function createAuth(db: Database) {
  const { appUrl, authSecret, google } = config();

  return betterAuth({
    appName: BRAND.name,
    secret: authSecret,
    // Without APP_URL (development only) the address follows the request, so a
    // phone on the same Wi-Fi or behind a tunnel can sign in too.
    baseURL: appUrl ?? { allowedHosts: ['*'], protocol: 'auto' },
    database: drizzleAdapter(db, { provider: 'pg', schema, usePlural: true }),
    socialProviders: google ? { google: { ...google, prompt: 'select_account' } } : undefined,
    account: { accountLinking: { enabled: true, trustedProviders: ['google'] } },
    session: { expiresIn: 30 * DAY, updateAge: DAY, cookieCache: { enabled: true, maxAge: 5 * 60 } },
    advanced: { trustedProxyHeaders: !appUrl, cookiePrefix: 'host' },
    plugins: [
      magicLink({
        expiresIn: SIGN_IN_LINK_MINUTES * 60,
        storeToken: 'hashed',
        async sendMagicLink({ email, url }, context) {
          const perEmail = await rateLimit(`sign-in:${email.toLowerCase()}`, 5, 15 * 60);
          // Keeps the form from being used to write to lots of strangers.
          const headers = context?.headers ?? new Headers();
          const network = clientNetwork(headers);
          const perNetwork = await rateLimit(`sign-in-from:${network}`, 30, 60 * 60);
          const refused = [perEmail, perNetwork].filter((limit) => !limit.allowed);
          if (refused.length > 0) {
            const minutes = Math.ceil(Math.max(...refused.map((limit) => limit.retryAfterSeconds)) / 60);
            throw new APIError('TOO_MANY_REQUESTS', { message: `Too many sign-in emails. Try again in ${minutes} min.` });
          }
          const link = confirmationLink(url);
          rememberSignInLink(email, link);
          await sendEmail(signInEmail(email, link, handedOverLocale(url) ?? buyerLocaleFrom(headers)));
        },
      }),
      nextCookies(),
    ],
  });
}

/**
 * Mail scanners open every link they see, which would use up a one-time link
 * before the host clicks it. The email points to a page with a button instead.
 */
function confirmationLink(verifyUrl: string): string {
  const verify = new URL(verifyUrl);
  const confirm = new URL('/sign-in/confirm', verify.origin);
  for (const name of ['token', 'callbackURL']) {
    const value = verify.searchParams.get(name);
    if (value) confirm.searchParams.set(name, value);
  }
  return confirm.toString();
}

/** People who come from the website have its language in the address they return to. */
export function handedOverLocale(verifyUrl: string): BuyerLocale | null {
  const back = new URL(verifyUrl).searchParams.get('callbackURL') ?? '/';
  if (!URL.canParse(back, verifyUrl)) return null;
  const lang = new URL(back, verifyUrl).searchParams.get('lang');
  return isBuyerLocale(lang) ? lang : null;
}

export type Auth = ReturnType<typeof createAuth>;

let instance: Promise<Auth> | undefined;

export function getAuth(): Promise<Auth> {
  instance ??= getDb()
    .then(createAuth)
    .catch((error) => {
      instance = undefined;
      throw error;
    });
  return instance;
}
