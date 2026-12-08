# Urlshortx-traffic-generation-platform

**Shotex**: a local app for promoting your urlshortx links honestly and seeing which posts bring real visitors.

- **Links + dashboard**: add short links, share tracked addresses (`/go/<slug>?s=<source>`), see real clicks by day and source, live. Bots and link-preview fetches are filtered. Enter each day's urlshortx views and earnings to compare.
- **Write posts**: Claude (or templates) writes posts for Telegram, Discord, Facebook, Reddit, X, WhatsApp and Pinterest. Every post goes to the queue as a draft.
- **Post queue + channels**: approve drafts. Telegram channels, Discord webhooks and Facebook Pages are published automatically with spacing and a daily cap per channel. Reddit, X, WhatsApp and Pinterest get copy and open buttons so you post them yourself.
- **Audience finder**: Claude suggests communities and hashtags with notes on their self-promotion rules. Mark each one as checked after reading its rules.
- **Landing pages**: simple articles at `/p/<slug>` with a button to your link. Useful where platforms block short links. Views and click-through are tracked.

## Run it

```bash
npm install
cp .env.example .env.local   # then fill in ANTHROPIC_API_KEY and ADMIN_PASSWORD
npm run dev                  # http://localhost:3000
```

Needs Node.js 22.13+ (uses the built-in `node:sqlite`). Data is stored in `data/shotex.db`.

For tracking and landing pages, visitors must be able to reach the app. Run it on a server or use a tunnel (`cloudflared tunnel --url http://localhost:3000`), set `ADMIN_PASSWORD` first, then save the public address on the Settings page.

## Rules the app keeps to

- Nothing is published without your approval.
- Only real visits are counted. There is no click simulation, no proxies, no auto-refresh.
- Auto-posting only goes to channels you own or manage, through official APIs, at a limited pace.
- Generated posts don't invent claims, reviews or urgency.

## Put it online

See [DEPLOY.md](DEPLOY.md): one small server with Docker, HTTPS via Caddy, and automatic deploys from GitHub Actions on every push to `main` (`.github/workflows/ci-cd.yml`).
