# XTRIO website (xtrio.co.uk)

Business site for XTRIO, web & app development, with a plans page and a password-protected admin at `/admin` for editing plans and prices.

- Front end: [Vite](https://vite.dev), plain HTML/CSS/JS (`index.html`, `admin.html`, `src/`)
- Server: Express (`server.js`) serves the built site and the plans API
- Plans storage: MySQL when `DATABASE_URL` (or `DB_HOST`) is set, otherwise `data/plans.json`

## Run locally

```bash
npm install
npm run preview                 # build, then serve on http://localhost:3000
# or, while editing:
ADMIN_PASSWORD=test npm run dev:server   # API on :3000
npm run dev                              # site on :5173, /api proxied to :3000
```

## Deploy on Hostinger (Node.js web app, Import Git repository)

| Setting | Value |
| --- | --- |
| Framework preset | Express (or "Other") |
| Branch | `main` |
| Node version | 22 (20.19+ works) |
| Install command | `npm install` |
| Build command | `npm run build` |
| Entry file / start | `server.js` (`npm start`) |

Environment variables:

| Name | What it's for |
| --- | --- |
| `ADMIN_PASSWORD` | Password for `/admin`. Use a long, unique one. Admin is disabled until it's set. |
| `ADMIN_PASSWORD_HASH` | Recommended instead of `ADMIN_PASSWORD`: run `npm run hash-password`, paste the `scrypt$…` value here and remove `ADMIN_PASSWORD`. |
| `DATABASE_URL` | Set automatically by Hostinger's database wizard (`mysql://user:pass@127.0.0.1:3306/db`). Takes priority over the `DB_*` variables. |
| `DB_HOST` | Alternative to `DATABASE_URL`: `127.0.0.1` |
| `DB_PORT` | `3306` |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | From the MySQL database you create in hPanel |
| `BACKUP_KEY` | Optional: long random text that locks the nightly backups. Without it a key file is made in the backup folder. Changing it makes older backups unreadable. |
| `BACKUP_DIR` | Optional: another folder for the nightly backups. |

Without the `DB_*` variables, plans are saved to `data/plans.json` on the server, which a redeploy can wipe. Create a MySQL database in hPanel and add the variables so plan changes are kept. The `plans` table is created and filled with the starting plans automatically on first run.

Every push to `main` redeploys the site.

## Editing plans

Go to `https://xtrio.co.uk/admin`, log in with `ADMIN_PASSWORD`, and click a plan to edit its name, badge, price, price note, description, features (one per line), button text and order. Untick "Show on website" to hide a plan without deleting it. Starting plans live in `server/default-plans.js` and are only used when the database is empty.

## Admin dashboard

`/admin` is a dashboard with a sidebar:

- **Overview**: active clients, recurring revenue from plan fees, agreements waiting for signature, pipeline, a "needs attention" list (unsigned or unsent agreements, overdue follow-ups, renewals, active clients without a signed agreement), clients by stage, agreements signed per month and recent activity.
- **Clients**: every business you work for, with status (lead, onboarding, active, paused, ended), business and contact details, category (Clients → Categories to add, rename or remove), contract start and end dates, plan and fees, next action and due date, tags, notes, private documents, and linked agreements. "+ Agreement" on a client page starts an agreement filled in from the client. When a client signs, their status moves to Active. On first start, a client is created for each client already in the agreements.
- **Agreements**, **Plans & pricing**: as below.
- **Activity log**: sign-ins (and failed ones), client, agreement and plan changes.
- **Security & backup**: signed-in devices (sign any of them out), failed sign-ins, and backups. Every night `server/backup.js` saves a locked copy of the database (not uploaded documents) in `~/xtrio-backups`, newest 14 kept; make one or download one here. Missing for 36 hours = an amber alert in Monitor. Put back on the server with `node scripts/restore-backup.js <file>`.

Security: each sign-in gets a random 256-bit session key in an HttpOnly, SameSite=Strict cookie (Secure on HTTPS). Only its SHA-256 hash is stored (`admin_sessions` table). Sessions end after 2 hours idle or 12 hours. 5 wrong passwords from one IP lock sign-in for 15 minutes (doubling each time), with a limit of 30 failures overall per 15 minutes. Every admin change needs the `X-XTRIO-Admin` header, which other sites can't send. Code: `server/auth.js`, `server/admin-routes.js`, `server/clients.js`, `server/collection.js` (tables `clients`, `admin_sessions`, `admin_activity`, `admin_settings`, created automatically).

## Monitor

`/admin` → **Monitor** shows every connected restaurant as green, amber or red, with open alerts and a **Call owner** button (the phone number comes from the client).

- **Connect**: Monitor → Connect a restaurant → copy the key → paste it on that restaurant's `/dev` page under XTRIO monitoring. Each restaurant has its own key; only its SHA-256 hash is kept here, and "New key" replaces it.
- **How it works**: the restaurant's website posts a small report every minute to `/api/monitor/beat` (order and booking numbers, times and counts, no customer details), and this server opens `/api/health` on each website every minute. The rules are in `server/monitor-rules.js`: orders not accepted (5 min) and bookings not confirmed (15 min, 9am to 11pm), both changeable per restaurant; website down, no till open, a till phone that can't ring or has a low battery, texts, emails, logins, card payments, website errors, paid services low, no backup for 36 hours.
- **Certificate and domain** (`server/site-expiry.js`): for each restaurant and for xtrio.co.uk, looked up every 12 hours (certificate from the website, domain date from its registry over RDAP). Domain: amber 21 days before, red 3 days before. Certificate: amber when it should have renewed itself, red 2 days before.
- **XTRIO itself down**: every connected restaurant's website notices that its report doesn't arrive and emails `NOTIFY_EMAIL` after 5 minutes, through the restaurant's own mailbox.
- **Alerts**: red sounds on your phone every 2 minutes (up to 30 minutes) until Seen, plus one email. Amber is one email (or one phone alert if email isn't set up). Email uses the same `SMTP_*` settings as quote requests.
- **Phone alerts** (`server/push.js`, `public/admin-sw.js`): turn on per device in Monitor. On iPhone add `/admin` to the Home Screen first. Keys are made once and kept in `admin_settings`.
- Runs only once a request arrives on xtrio.co.uk, so preview copies never send alerts. For testing on your computer: `MONITOR_LIVE=1 MONITOR_ALLOW_HTTP=1`.
- Tables: `monitor_links`, `monitor_states`, `monitor_checks`, `monitor_expiry`, `monitor_alerts`, `monitor_seen`, `push_devices`.

## Client agreements

`/admin` → **Client agreements**: create a service agreement for a client (website, ordering app and Stripe Connect payments, under the law of England and Wales), fill in the client, plan and fees, then **Sign & get link**. That signs it for XTRIO and gives a private link (`/agreement/<token>`) with WhatsApp and email buttons. The client reads it on their phone or computer, fills in their business details (step 1), uploads a photo of their passport or driving licence and optional proof of address (step 2), then draws a signature and signs (step 3). The signed copy (text snapshot, SHA-256 fingerprint, time, IP address, browser, signature image) is saved in the `agreements` table and can't be edited or deleted. Either side can print or save it as a PDF from the link.

- Template and clause text: `server/agreement-template.js` (plain-English agreement with Plans A, B and C; sections that don't apply to the chosen plan are left out). Prices are fields: set defaults for new agreements under Agreements → Default prices, and change any of them per client in the agreement editor (bump `AGREEMENT_VERSION` when you change the wording; signed agreements keep the text they were signed with)
- Storage: `server/agreements.js` (MySQL, or `data/agreements.json` without a database)
- ID documents: `server/agreement-files.js`. Stored in the `agreement_files` table (or `data/uploads/`), never in the public site folder, and only served to a logged-in admin. JPG, PNG, WebP or PDF up to 6 MB, checked by file content. Keep them for the agreement plus 6 years, then delete them from the agreement in `/admin`.
- First-run draft (Spice Cottage): `server/seed-agreements.js`
- Signing page: `agreement.html`, `src/agreement.js`, `src/agreement.css`

Have a solicitor review the template before relying on it.

## Where things live

- `index.html`: page content (hero, services, our work, process, plans, contact)
- `admin.html`, `src/admin.js`, `src/admin.css`: admin dashboard
- `src/style.css`: styles; brand colours are CSS variables at the top
- `src/main.js`: menu, scroll effects, plans loading, contact form
- `server.js`, `server/`: Express server, auth, plans storage
- `public/brand/`: "three screens" logo set (SVG); `src/logo.js` draws and animates the same shapes in the header

## Quote requests and email alerts

The "Get a quote" form on the site posts to `/api/quote`. Every request is saved and shows in the admin under **Quote requests** (and on the Overview while it's new). From there you can reply, set a status, keep notes and turn a request into a client.

Email alerts: add these environment variables on Hostinger to get an email for every new request (reply-to is set to the customer, so you can answer straight from your inbox):

| Name | Value |
| --- | --- |
| `SMTP_HOST` | `smtp.gmail.com` for Gmail, `smtp.hostinger.com` for Hostinger Email |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | The mailbox that sends, e.g. `xtrio.co.uk@gmail.com` |
| `SMTP_PASS` | For Gmail, an **App password** (Google Account → Security → 2-Step Verification → App passwords), not your normal password |
| `NOTIFY_EMAIL` | Optional. Where alerts go (default `xtrio.co.uk@gmail.com`) |

Use **Send test email** on the Quote requests page to check it works.

## Plan prices on the website

Plans show "Tailored quote" and a "Get a quote" button instead of a price, so each client gets a negotiated quote. To show a plan's price, tick **Show price on website** on that plan in the admin.

## XTRIO Monitor app

`/monitor` is the live board for the people who watch the restaurants: orders not accepted, late or on time, open alerts with **Call restaurant**, **Call owner** and **I'm on it**, each restaurant's day, and what was solved and by whom. It works in any browser and as an Android app (`public/downloads/xtrio-monitor.apk`) that sounds an alarm on a locked phone.

- **Add a person**: admin → Monitor → XTRIO Monitor app → name → a 6-digit code (15 minutes, one use). They type it in the app. They can't open the admin: their key only reads the board and marks alerts. Remove stops it at once.
- Code: `monitor.html`, `src/monitor-app.js`, `src/monitor-app.css`, `server/monitor-app.js` (`board()` is in `server/monitor.js`). Table: `monitor_codes`; linked phones are in `admin_alarm_phones` with role `monitor`.
- **Late orders**: amber at 10 minutes past the promised time (per restaurant, Settings), red 15 minutes after that. Red also for a kitchen ticket not printed for 2 minutes; a printer fault with nothing waiting is amber.
- **Calls and business**: amber for a missed call not rung back in 5 minutes or a call that was cut off (red from 3), no phone on to answer, online orders switched off while open, 3 rejected orders in an hour, and no orders for 90 minutes when there are usually 3 or more.
- **I'm on it runs out**: after 5 minutes for an order not accepted, 10 minutes for a late order or a printer, the alarm sounds again if it is still not solved.
- **Another restaurant**: connect it on the Monitor page. Its website must send the report described in `server/monitor-rules.js` (`cleanReport`); parts it leaves out are simply not judged.

## Alarm on Android phones

The XTRIO Admin Android app (`public/downloads/xtrio-admin.apk`) shows `/admin` and sounds an alarm for urgent Monitor alerts, also on a locked phone. Signing in inside the app links the phone (`src/alarm-phone.js`, `server/alarm-phones.js`). Linked phones, a test alarm and Remove are on the Monitor page. The app's code and signing key are in a private repository.

## To do

- Starting plan prices come from the 17 Dec 2026 pricing notes; setup fee and yearly fee amounts aren't shown yet. Set them in `/admin`.
- Add a privacy policy page once the form collects data on a server.
