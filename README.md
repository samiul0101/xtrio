# XTRIO website (xtrio.co.uk)

One-page business site for XTRIO, web & app development. Built with [Vite](https://vite.dev) as plain HTML, CSS and JS.

## Run locally

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # outputs static files to ./dist
npm run preview  # serve the built site
```

## Deploy on Hostinger (Node.js web app, Import Git repository)

| Setting | Value |
| --- | --- |
| Framework preset | Vite |
| Branch | `main` |
| Node version | 20 or 22 |
| Root directory | `./` |
| Install command | `npm install` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Environment variables | none |

Every push to `main` redeploys the site.

## Where things live

- `index.html`: all page content (hero, services, work, process, pricing, contact)
- `src/style.css`: styles; brand colours are CSS variables at the top
- `src/main.js`: mobile menu, scroll effects, contact form
- `public/brand/`: polished ocean logo set (SVG)

## To do

- **Contact form is not wired to a server.** On submit it opens the visitor's email app with the enquiry pre-filled to `hello@xtrio.co.uk` (see `CONTACT_EMAIL` in `src/main.js`). Swap in a form service or API when ready.
- `hello@xtrio.co.uk` must exist as a real mailbox (or forwarder) before launch.
- Pricing section is deliberately general (no figures) until plans, cancellation and refund terms are final.
- Add a privacy policy page once the form collects data on a server.
