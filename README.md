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
| `SESSION_SECRET` | Optional. Any long random string; signs the admin login cookie. |
| `DATABASE_URL` | Set automatically by Hostinger's database wizard (`mysql://user:pass@127.0.0.1:3306/db`). Takes priority over the `DB_*` variables. |
| `DB_HOST` | Alternative to `DATABASE_URL`: `127.0.0.1` |
| `DB_PORT` | `3306` |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | From the MySQL database you create in hPanel |

Without the `DB_*` variables, plans are saved to `data/plans.json` on the server, which a redeploy can wipe. Create a MySQL database in hPanel and add the variables so plan changes are kept. The `plans` table is created and filled with the starting plans automatically on first run.

Every push to `main` redeploys the site.

## Editing plans

Go to `https://xtrio.co.uk/admin`, log in with `ADMIN_PASSWORD`, and click a plan to edit its name, badge, price, price note, description, features (one per line), button text and order. Untick "Show on website" to hide a plan without deleting it. Starting plans live in `server/default-plans.js` and are only used when the database is empty.

## Client agreements

`/admin` → **Client agreements**: create a service agreement for a client (website, ordering app and Stripe Connect payments, under the law of England and Wales), fill in the client, plan and fees, then **Sign & get link**. That signs it for XTRIO and gives a private link (`/agreement/<token>`) with WhatsApp and email buttons. The client reads it on their phone or computer, fills in their business details (step 1), uploads a photo of their passport or driving licence and optional proof of address (step 2), then draws a signature and signs (step 3). The signed copy (text snapshot, SHA-256 fingerprint, time, IP address, browser, signature image) is saved in the `agreements` table and can't be edited or deleted. Either side can print or save it as a PDF from the link.

- Template and clause text: `server/agreement-template.js` (bump `AGREEMENT_VERSION` when you change the wording; signed agreements keep the text they were signed with)
- Storage: `server/agreements.js` (MySQL, or `data/agreements.json` without a database)
- ID documents: `server/agreement-files.js`. Stored in the `agreement_files` table (or `data/uploads/`), never in the public site folder, and only served to a logged-in admin. JPG, PNG, WebP or PDF up to 6 MB, checked by file content. Keep them for the agreement plus 6 years, then delete them from the agreement in `/admin`.
- First-run draft (Spice Cottage): `server/seed-agreements.js`
- Signing page: `agreement.html`, `src/agreement.js`, `src/agreement.css`

Have a solicitor review the template before relying on it.

## Where things live

- `index.html`: page content (hero, services, our work, process, plans, contact)
- `admin.html`, `src/admin.js`, `src/admin.css`: plans admin
- `src/style.css`: styles; brand colours are CSS variables at the top
- `src/main.js`: menu, scroll effects, plans loading, contact form
- `server.js`, `server/`: Express server, auth, plans storage
- `public/brand/`: ocean logo set (SVG)

## To do

- **Contact form is not wired to a server.** On submit it opens the visitor's email app with the enquiry pre-filled to `hello@xtrio.co.uk` (see `CONTACT_EMAIL` in `src/main.js`).
- `hello@xtrio.co.uk` must exist as a real mailbox (or forwarder) before launch.
- Starting plan prices come from the 17 Dec 2026 pricing notes; setup fee and yearly fee amounts aren't shown yet. Set them in `/admin`.
- Add a privacy policy page once the form collects data on a server.
