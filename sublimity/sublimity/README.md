# Sublimity

Minimal sign up / log in app with a personal message feed and an editable profile
(bio + profile picture), backed by Turso.

## Deploying to Railway

1. Push this folder to a GitHub repo, or use the Railway CLI from inside it:
   ```
   railway init
   railway up
   ```
2. In the Railway dashboard, open your service → **Variables** tab, and add:
   ```
   TURSO_DATABASE_URL=libsql://your-db-name.aws-us-east-1.turso.io
   TURSO_AUTH_TOKEN=<your rotated Turso token>
   JWT_SECRET=<generate one — see below>
   NODE_ENV=production
   ```
   Generate a `JWT_SECRET` locally with:
   ```
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
3. Railway sets `PORT` automatically — don't override it.
4. Deploy. The schema (users, messages, likes and follows tables) is created automatically
   on first boot — no manual migration step.

## Running locally

```
cp .env.example .env   # fill in real values, this file is gitignored (see .gitignore)
npm install
npm start
```

## Appearance

Banners (animated look, color, or image/GIF up to 4MB) are saved on the account, so
others see them. The website background (including GIF or video up to 30MB) and
light/dark mode stay in the visitor's own browser.

Look & feel (font, text size, feed spacing, solid/glass cards, reduce motion, and an
optional accent color that tints likes, links and the Follow button) is personal —
nobody else sees it — but it's saved on the account as a small JSON blob (a `look`
column, added automatically on boot), so it follows you across devices instead of
resetting in a new browser. A copy is kept in that browser's localStorage too, so it
still applies instantly and works offline; the account copy is only what lets it show
up somewhere new.

Profile picture and banner outlines (solid, dashed, double or glow, in any color) are
saved on the account so others see them. They're stored as `style:#rrggbb`, checked
against a strict pattern on the server, and the two new columns are added
automatically on boot. Settings has three sections (Profile, Site, Look & feel) and a
live preview of your profile at the top.

## What's actually protecting this app

- **Passwords** are hashed with bcrypt (cost 12) — never stored or logged in plaintext.
- **SQL injection** isn't possible through the API: every query uses bound
  parameters (`?` placeholders), never string-built SQL.
- **Sessions** are a JWT in an `httpOnly`, `secure`, `sameSite=strict` cookie —
  invisible to JavaScript, so it can't be stolen by an XSS payload even if one
  slipped through.
- **Brute force**: failed logins are limited to 10 per 15 minutes per IP (successful
  logins don't count), sign-ups to 20 per hour per IP, and all API traffic to 300
  requests per minute per IP. Failed logins take the same time whether or not the
  username exists, so response timing can't be used to discover accounts.
- **Sessions** are signed with a fixed algorithm (HS256), and the server refuses to
  start if `JWT_SECRET` is missing or shorter than 32 characters.
- **Usernames** are unique regardless of case, so "Bob" can't impersonate "bob".
- **Passwords** are limited to 72 bytes (bcrypt ignores anything beyond that).
- **XSS**: message content and bios are inserted via `textContent`, never
  `innerHTML`, and a strict Content-Security-Policy (via Helmet) blocks inline
  scripts outright.
- **File upload**: profile pictures are capped at 4MB, and the file's actual bytes
  (not the type the browser claims) must match PNG, JPEG, WEBP or GIF. Avatars are
  served with a locked-down Content-Security-Policy.
- **Usernames** are unique at the database level (a `UNIQUE` constraint), not
  just checked in application code.
- **Secrets** live only in Railway's environment variables — nothing is
  hardcoded or committed.

## Honest limits

No security setup is "unhackable" — that's not a real claim anyone can back up.
What's here closes the common, well-understood holes (the ones above). A few
things it deliberately does **not** do, worth knowing:

- No email verification or password reset flow yet.
- No 2FA.
- Rate limiting is per-IP and in-memory — fine for a small app on a single
  Railway instance, but wouldn't survive multiple instances without a shared
  store (e.g. Redis) behind it.
- Profile pictures are stored as base64 text in the database. Fine at small
  scale; move to object storage (S3, Cloudflare R2, etc.) if this grows.
