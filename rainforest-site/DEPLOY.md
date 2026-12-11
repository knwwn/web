# Deploying Understory for free (Render/Railway + Turso)

This gets you: a live site, a custom domain, and accounts/posts/likes that
survive restarts — all on free tiers, no credit card required for either
service.

Why two services instead of one? Most free web-service tiers have a
**temporary filesystem** — anything written to disk (like a SQLite file)
gets wiped on restart, redeploy, or when the free service spins back up
after being idle. Turso is a small hosted database built on SQLite, so the
app talks to it the same way it would a local file, but the data lives
somewhere that doesn't get wiped. The app already supports both — it just
reads `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` from the environment.

## 1. Put the code on GitHub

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
`libsql://`). The second prints your `TURSO_AUTH_TOKEN`. Save both.

(If you'd rather not use a terminal, Turso's web dashboard at
[turso.tech](https://turso.tech) also lets you create a database and
generate a token from a browser.)

## 3. Create the web service (Railway or Render)

**Railway:** New Project → Deploy from GitHub repo → select this repo. If
the repo has other folders at its root, set **Root Directory** to
`rainforest-site` in the service's Settings. Add the environment variables
below under the **Variables** tab, then generate a domain under
**Networking**.

**Render:** New → Web Service → connect the repo.
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Instance Type:** Free

Either way, add these environment variables:

| Key | Value |
|---|---|
| `SESSION_SECRET` | any long random string (e.g. generate one with `openssl rand -hex 32`) |
| `TURSO_DATABASE_URL` | the `libsql://...` URL from step 2 |
| `TURSO_AUTH_TOKEN` | the token from step 2 |
| `NODE_ENV` | `production` |

## 4. Attach your custom domain

In your host's dashboard, add a custom domain under Networking/Settings.
It'll show you a DNS record (usually a `CNAME`, or an `A`/`ALIAS` record
for a root domain) to add wherever you registered the domain. DNS changes
can take anywhere from a few minutes to a few hours to take effect. Your
host issues a free TLS certificate automatically once the DNS record is
verified.

## Updating the live site later

Push new commits to the connected GitHub branch — your host redeploys
automatically. Your Turso data is untouched by deploys, since it never
lived on the host's disk in the first place.
