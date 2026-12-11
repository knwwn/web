# Deploying Understory for free (Render + Turso)

This gets you: a live site, a custom domain, and accounts/messages that
survive restarts — all on free tiers, no credit card required for either
service.

Why two services instead of one? Render's free web services have a
**temporary filesystem** — anything written to disk (like a SQLite file)
gets wiped on restart, redeploy, or when the free service spins back up
after being idle. Turso is a small hosted database built on SQLite, so the
app talks to it the same way it would a local file, but the data lives
somewhere that doesn't get wiped. The app already supports both — it just
reads `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` from the environment.

## 1. Put the code on GitHub

Render deploys from a Git repository.

```bash
cd rainforest-site
git init
git add .
git commit -m "Initial commit"
```

Then create a new repository on [github.com](https://github.com/new) and
push to it (GitHub shows the exact commands after you create it).

## 2. Create a free Turso database

Install the CLI and sign up:

```bash
curl -sSfL https://get.tur.so/install.sh | bash
turso auth signup
```

Create a database and get its connection details:

```bash
turso db create understory-db
turso db show understory-db --url
turso db tokens create understory-db
```

The first command's output is your `TURSO_DATABASE_URL` (starts with
`libsql://`). The second prints your `TURSO_AUTH_TOKEN`. Save both — you'll
paste them into Render in a moment.

(If you'd rather not use a terminal, Turso's web dashboard at
[turso.tech](https://turso.tech) also lets you create a database and
generate a token from a browser — look for "Create Database" and "Create
Token" buttons after signing in.)

## 3. Create the Render web service

1. Go to [render.com](https://render.com) and sign up (free, no card).
2. **New** → **Web Service** → connect the GitHub repo you just pushed.
3. Settings:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
4. Under **Environment**, add these variables:

   | Key | Value |
   |---|---|
   | `SESSION_SECRET` | any long random string (e.g. generate one with `openssl rand -hex 32`) |
   | `TURSO_DATABASE_URL` | the `libsql://...` URL from step 2 |
   | `TURSO_AUTH_TOKEN` | the token from step 2 |
   | `NODE_ENV` | `production` |

5. Click **Create Web Service**. Render builds and deploys it — you'll get
   a URL like `understory.onrender.com` when it's done.

## 4. Attach your custom domain

In the Render dashboard, open your service → **Settings** → **Custom
Domains** → **Add Custom Domain**, enter your domain, and Render will show
you a DNS record (usually a `CNAME`, or an `A`/`ALIAS` record for a root
domain) to add at wherever you registered the domain (Namecheap, GoDaddy,
Cloudflare, etc.). DNS changes can take anywhere from a few minutes to a
few hours to take effect. Render issues a free TLS certificate
automatically once the DNS record is verified.

## What to expect on the free tier

- The service **spins down after 15 minutes of no traffic** and takes
  about a minute to wake back up on the next visit. This is normal and
  doesn't affect your data — Turso stays up independently.
- Each workspace gets 750 free instance-hours a month, which comfortably
  covers one always-idle-eventually hobby site.
- Turso's free tier (5 GB storage, 500M row reads/month, 10M row
  writes/month) is far more than a small site like this will use.

## Updating the live site later

Push new commits to the connected GitHub branch — Render redeploys
automatically. Your Turso data is untouched by deploys, since it never
lived on Render's disk in the first place.
