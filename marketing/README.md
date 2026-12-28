# FleetPulse Marketing Site (`marketing/`)

Standalone **Next.js 16 App Router + React 19 + Tailwind CSS v4** website for `www.fleetpulse.com.au`.

- Completely isolated from the SaaS dashboard (`fleet-platform/frontend/`).
- All **Login**, **Get Started**, and **Start Free Pilot** links route to **`https://app.fleetpulse.com.au/login`**.
- Uses **Next.js `<Image>`** optimization (AVIF/WebP), Google `Geist` font via `next/font`, static prerendering, `sitemap.xml`, and `robots.txt`.

## Local Development

```powershell
cd marketing
npm install
npm run dev      # http://localhost:3002
npm run lint
npm run build
```

## Deploying `marketing/` to Vercel (Separate Project)

1. Go to **Vercel → Add New → Project** and import `bikash-official/fleetpulse`.
2. Set **Root Directory** to `marketing`.
3. Confirm Framework Preset is **Next.js**, Build Command is `next build`, and Install Command is `npm install` (or `npm ci` once lockfile is committed).
4. Click **Deploy** (no backend environment variables are required for the static marketing site).

## Connecting `fleetpulse.com.au` Domains

| Domain | Vercel Project | Root Directory |
|---|---|---|
| `www.fleetpulse.com.au` | `fleetpulse-marketing` | `marketing` |
| `fleetpulse.com.au` (apex redirect → `www`) | `fleetpulse-marketing` | `marketing` |
| `app.fleetpulse.com.au` | `fleetpulse` (existing SaaS) | `fleet-platform/frontend` |

1. In the **marketing** Vercel project → **Settings → Domains**, add `www.fleetpulse.com.au` and `fleetpulse.com.au` (set apex to redirect to `www.fleetpulse.com.au`).
2. Add the DNS records Vercel displays at your registrar:
   - `A` record for `@` → Vercel IP shown in dashboard
   - `CNAME` record for `www` → `cname.vercel-dns.com`
3. In the existing **SaaS** Vercel project → **Settings → Domains**, add `app.fleetpulse.com.au` with its `CNAME` pointing to `cname.vercel-dns.com`.
4. Leave `api.fleetpulse.com.au` and `gps.fleetpulse.com.au` pointing to your AWS Sydney backend / NLB.

## Optional Contact Form Backend

`components/ContactForm.tsx` currently opens a pre-filled `mailto:ops@fleetpulse.com.au` draft with zero external dependencies. To switch to Formspree later, replace `handleSubmit` with a `fetch('https://formspree.io/f/<FORM_ID>', { method: 'POST', ... })` call.
