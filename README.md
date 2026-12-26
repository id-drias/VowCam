# SnapVault

A disposable camera and shared album for weddings and parties.

Guests scan a QR code and a camera opens in their browser, with no app and no account. Their photos stay hidden until the moment the hosts choose, or show up at once in a shared gallery. Hosts get signs to print, a live slideshow for the projector, and every original in a ZIP.

![The guest camera, the countdown, the album and a printed sign](docs/overview.jpg)

- [Run it on your computer](#run-it-on-your-computer)
- [Try it on a phone](#try-it-on-a-phone)
- [Put it online](#put-it-online)
- [Before the first real event](#before-the-first-real-event)
- [How it works](#how-it-works)
- [Commands and tests](#commands-and-tests)
- [Known limits](#known-limits)

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.13 or newer. There is nothing else to install or sign up for.

```
npm install
npm run db:seed
npm run dev
```

Open <http://localhost:3000/sign-in> and sign in as `demo@example.com`. No email is sent: the sign-in link appears on the page.

`db:seed` makes three events and prints their guest links. Run it again whenever you want them fresh (stop the dev server first). It only replaces the demo events, never your own.

| Event | What it shows |
| --- | --- |
| Nora & Sami | Pro pass. An open album with photos, a clip and voice notes. New photos wait for the host's approval |
| Yasmine turns 30 | Standard pass. Photos are hidden until tomorrow at 10:00. Press "Develop now" on its dashboard page to see the reveal |
| Summer party 4B | Free plan, three weeks away. The camera is open |

Until you fill in `.env.local`, these stand in for the real services:

| Service | On your computer |
| --- | --- |
| Postgres | An embedded Postgres in `.data/postgres` |
| Photo storage | Files in `.data/storage` |
| Email | The sign-in link is shown on screen |
| Stripe | A test checkout page, with no card |

To start over completely, stop the server and delete the `.data` folder.

## Try it on a phone

Phones only open the camera on `https://` addresses, so `http://192.168.…` is not enough.

**With a tunnel (easiest).** Keep `npm run dev` running, and in a second terminal:

```
npx cloudflared tunnel --url http://localhost:3000
```

Open the `https://….trycloudflare.com` address it prints on your computer. Sign in there, and the QR codes carry that address too, so you can scan them with a phone.

**On the same Wi-Fi.** Run `npm run dev:phone` (the first time, it may ask to install a local certificate) and open `https://<your computer's IP address>:3000` on the computer and the phone. The phone warns about the certificate; continue anyway.

**Without signal.** Offline mode only exists in a production build. Put `ALLOW_LOCAL_SERVICES=true` in `.env.local`, run `npm run build` and `npm start`, and open a tunnel as above. Then switch on aeroplane mode, take a few shots, close the page, open it again, and watch them send when you are back online.

## Put it online

Copy `.env.example` to `.env.local` and fill it in as you go. Every variable is explained there.

### 1. Database

Any Postgres 14 or newer. Put its address in `DATABASE_URL`, then create the tables:

```
npm run db:migrate
```

Run this again before every deploy. It does nothing when there is nothing new.

### 2. Photo storage

Any S3-compatible bucket: Cloudflare R2, AWS S3, Supabase Storage, MinIO. Keep the bucket **private**. Phones upload straight to it with addresses that work for one file and fifteen minutes.

Fill in the `S3_` variables, then give the bucket this CORS rule, with your own address:

```json
[
  {
    "AllowedOrigins": ["https://your-domain.com"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

Without it every photo waits on the phone and never arrives.

On a single server with its own disk you can use `STORAGE_DRIVER=local` instead. Back up the `.data` folder.

### 3. Email

Hosts sign in with a link, so this has to work. Set `EMAIL_FROM`, and either `RESEND_API_KEY` or `SMTP_URL`.

### 4. Payments

1. Put your secret key in `STRIPE_SECRET_KEY`. Start with the test key (`sk_test_…`).
2. In Stripe, add a webhook for `https://your-domain.com/api/stripe/webhook` with these events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed`.
3. Put its signing secret in `STRIPE_WEBHOOK_SECRET`.

There are no products to create in Stripe. Prices and limits live in `src/lib/plans.ts`. A full refund in Stripe takes the pass back by itself. When a host disputes a payment with their bank, you get an email at `NEXT_PUBLIC_SUPPORT_EMAIL`, and the pass goes only if you lose.

Stripe only accepts businesses in [certain countries](https://stripe.com/global), so check yours first. Without Stripe the site still works, and every event stays on the free plan.

### 5. Google sign-in (optional)

Create an OAuth client of the type "Web application", with `https://your-domain.com/api/auth/callback/google` as its redirect address. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

### 6. Check it

```
npm run check:setup
```

This tries each service the way the app will: it uploads, reads back and deletes a small file, checks the CORS rule, logs in to the mail server, and looks for the Stripe webhook. It names whatever is missing.

### 7. Deploy

The build reads `APP_URL` and the `NEXT_PUBLIC_` variables, so set them first and build again when they change.

**Vercel.** Import the repository and add the variables from `.env.local`. `vercel.json` already schedules the daily cleanup; it needs `CRON_SECRET`. Vercel's free plan is for non-commercial use only, so you need a paid one to sell passes.

**Your own server.**

```
npm ci
npm run build
npm run db:migrate
npm start
```

Put a web server with HTTPS in front of it. It must replace the `X-Forwarded-For` header with the visitor's address rather than add to it, because the limit on guessing event codes counts per address. With `STORAGE_DRIVER=local`, also let it accept uploads of 250 MB. In nginx:

```
client_max_body_size 250m;
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_set_header X-Forwarded-For $remote_addr;
}
```

Then call the cleanup once a day, for example from cron:

```
17 4 * * * curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://your-domain.com/api/cron/cleanup
```

Point your uptime monitor at `/api/health`. It answers 503 when the database is unreachable.

## Before the first real event

- [ ] **Choose a name you can keep.** "SnapVault" is a registered NetApp trademark for backup software. The name lives in `src/lib/brand.ts`. After changing it, run `npm run brand:images` to redraw the icons and the link preview.
- [ ] **Have the legal pages checked.** `/privacy` and `/terms` describe what the app really does, but they are drafts. The refund rule, the 60 days' notice before closing and the limit on liability are suggestions, not advice. Set `NEXT_PUBLIC_LEGAL_NAME` and `NEXT_PUBLIC_LEGAL_ADDRESS`.
- [ ] **Have the translations read.** French, Spanish and Arabic (`src/i18n`) have not been checked by native speakers.
- [ ] **Decide how long you keep photos.** Nothing is ever deleted unless a host deletes it, and storage costs money every month.
- [ ] **Rehearse** with an iPhone and an Android phone, at the venue if you can: photo, clip, voice note, aeroplane mode, live screen. Print one sign and scan it.
- [ ] **Switch Stripe to live mode.** That is a new key and a new webhook. Buy a pass yourself, then refund it.
- [ ] **Turn on backups** for the database and the bucket.

## How it works

**A photo is never lost between the shutter and the server.** The shot is saved in the browser (IndexedDB) before anything is sent. It leaves from the open page, or from a service worker after the tab is closed where the browser allows that. Repeating an upload is harmless: each shot has its own ID and the server counts it once.

**The shot limit is kept by the server,** inside the same transaction that books the upload, so opening a second tab or going offline does not give a guest more shots.

**Hidden means hidden.** Before the reveal, no guest gets a photo's address from the server, not even for their own. Hosts can look early, or choose to be surprised with everyone else.

**Files are not trusted.** Upload addresses are signed for one exact type and size, and the first bytes are checked against the type. Locations are removed from photos and clips on the phone, before they are sent.

**Guests are anonymous.** Each phone gets a signed token for one event. Codes are six characters, and wrong guesses are limited per network.

**The live screen** asks for news every five seconds. If the connection drops, it keeps showing the photos it has.

| Folder | What is in it |
| --- | --- |
| `src/app` | Pages and API routes (Next.js App Router) |
| `src/server` | Everything that touches the database, storage, payments and email |
| `src/client` | Camera, film looks, upload queue, gallery and live screen logic |
| `src/components` | The interface, by area: `guest`, `host`, `live`, `site`, `ui` |
| `src/lib` | Rules shared by both sides: plans, event rules, media types, dates |
| `src/i18n` | Guest texts and printed signs in four languages |
| `src/sw` | The service worker, built into `public/sw.js` |
| `drizzle` | Database migrations |
| `tests`, `e2e` | Unit and integration tests, and tests in a real browser |

Things you may want to change: prices and limits in `src/lib/plans.ts`, the name in `src/lib/brand.ts`, film looks in `src/lib/film.ts`, sign wording in `src/i18n/signs.ts`, and sign layouts in `src/server/print/templates`.

## Commands and tests

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the site for development |
| `npm run dev:phone` | The same over HTTPS, for phones on your Wi-Fi |
| `npm run build`, `npm start` | Builds and runs the production site |
| `npm run check` | Types, code style and all tests except the browser ones |
| `npm run test:e2e` | Plays a party in a real browser, on a production build |
| `npm run check:setup` | Tries the services in your settings |
| `npm run db:seed` | Makes the demo events |
| `npm run db:generate` | Writes a migration after you change `src/server/db/schema.ts` |
| `npm run db:migrate` | Updates the database in `DATABASE_URL` |
| `npm run brand:images` | Redraws the icons and the link preview |

Before the first `test:e2e`, run `npx playwright install chromium`, or set `CHROME_PATH` to a Chrome you already have. Your dev server can keep running: the tests use port 3200 and their own database.

The tests run on the embedded database. To run them on a real Postgres and a real bucket too, set the `TEST_` variables listed in `tests/integration/services.test.ts`, and point them at an empty database and bucket.

## Known limits

- **Clips are not converted.** Phones that can record MP4 do. The few that only record WebM make clips that older iPhones may not play.
- **HEIC photos** are turned into JPEG by iPhones as they are picked. Picked on a computer, they are stored as they are, and browsers that cannot show HEIC have no preview.
- **A guest who clears their browser data** or opens a private window joins as a new guest, with a new roll. That is the price of not asking for an account. Hosts can see and block guests.
- **After the tab is closed,** waiting photos go out by themselves in Chrome and other browsers with background sync. Safari and Firefox send them when the guest opens the link again.
- **On iPhones** there is no vibration at the shutter, and whether the flash works depends on the iOS version. The button only shows where it does.
- **Prices are in euros.** `CURRENCY` in `src/lib/plans.ts` changes that for everyone.

## Licences

The fonts are under the SIL Open Font License; see `assets/fonts/LICENSE.txt`. The demo photos, clip and voice notes were made for this project.
