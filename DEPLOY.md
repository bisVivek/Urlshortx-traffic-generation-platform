# Putting Shotex online

Shotex keeps its data in a SQLite file and runs the auto-publisher inside the server process, so it needs a host that keeps a process running and keeps files between deploys. Serverless hosts (Vercel, Netlify) can do neither. The setup below uses one small Linux server (VPS) with Docker.

```
GitHub push to main
  -> GitHub Actions: lint, build, Docker image, smoke test
  -> image pushed to ghcr.io/bisvivek/urlshortx-traffic-generation-platform
  -> SSH to your server: docker compose pull + up
Server: Caddy (HTTPS, free certificate) -> Shotex container -> data volume
```

## What you need

- **A server**: any Ubuntu 22.04/24.04 VPS with 1 GB RAM is enough. For example Hetzner CX22 (about €4/month), DigitalOcean Basic ($6/month) or Oracle Cloud's Always Free tier.
- **A domain or subdomain**: for example `links.yourdomain.com`. Free option: a DuckDNS subdomain.

## One-time setup (about 20 minutes)

### 1. Point the domain at the server
In your DNS settings, add an **A record**: `links` → your server's IP address.

### 2. Install Docker on the server
```bash
ssh root@YOUR_SERVER_IP
curl -fsSL https://get.docker.com | sh
mkdir -p ~/shotex
```

### 3. Create the server's settings file
```bash
nano ~/shotex/.env
```
Paste this, with your values (template: `deploy/server.env.example`):
```
DOMAIN=links.yourdomain.com
PUBLIC_BASE_URL=https://links.yourdomain.com
ADMIN_PASSWORD=a-long-random-password
ANTHROPIC_API_KEY=your-claude-api-key
```
Then `chmod 600 ~/shotex/.env`. This file never goes to GitHub.

### 4. Create a deploy key
On your own computer:
```bash
ssh-keygen -t ed25519 -f shotex_deploy -N ""
ssh-copy-id -i shotex_deploy.pub root@YOUR_SERVER_IP
ssh-keyscan -H YOUR_SERVER_IP          # copy this output for DEPLOY_KNOWN_HOSTS
```

### 5. Add GitHub secrets
In the repo: **Settings → Secrets and variables → Actions → New repository secret**

| Secret | Value |
|---|---|
| `DEPLOY_HOST` | server IP or hostname |
| `DEPLOY_USER` | `root` (or your sudo user that can run docker) |
| `DEPLOY_SSH_KEY` | full contents of the `shotex_deploy` private key file |
| `DEPLOY_KNOWN_HOSTS` | output of `ssh-keyscan` from step 4 (recommended) |
| `DEPLOY_URL` | `https://links.yourdomain.com` (used to check the site after deploy) |

### 6. Deploy
Push to `main`, or open **Actions → CI/CD → Run workflow**. The first deploy takes a few minutes. Caddy gets the HTTPS certificate automatically when the site is first reached.

Open `https://links.yourdomain.com` and log in with `ADMIN_PASSWORD`.

## Day to day

- **Every push to main** is tested, built and deployed automatically. If lint, the build or the container check fails, nothing is deployed.
- **Pull requests** run the same checks without deploying.
- **Without the DEPLOY_\* secrets** the workflow still tests and publishes the image, then skips the deploy with a notice.

Useful commands on the server:
```bash
cd ~/shotex
docker compose ps                 # status
docker compose logs -f app        # app logs (publisher runs every minute)
docker compose restart app        # restart after editing .env
```

## Backups

All data is in the `shotex_shotex-data` Docker volume. To copy it off the server:
```bash
cd ~/shotex
docker compose exec app node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('/app/data/shotex.db').exec(\"VACUUM INTO '/app/data/backup.db'\")"
docker compose cp app:/app/data/backup.db ./shotex-backup-$(date +%F).db
```

## Notes

- The admin pages need `ADMIN_PASSWORD` on a public server. Tracked links (`/go/...`), landing pages (`/p/...`) and `/api/health` are public.
- If the GitHub repo is private, the image is private too. The workflow logs the server in to GitHub's registry on each deploy.
- To run the image elsewhere (Railway, Fly.io, Render with a disk), use the `Dockerfile` and mount a persistent volume at `/app/data`.
