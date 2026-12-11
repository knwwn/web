# Understory

A simple, dark, rainforest-inspired website: a homepage, user accounts with
login, a working contact form, and responsive styling throughout.

## Stack

- Node.js + Express 5
- EJS templates (server-rendered, no build step)
- SQLite-compatible database via `@libsql/client` for users and contact
  messages — works against a local file for development, or a free hosted
  [Turso](https://turso.tech) database in production so data survives
  restarts even on hosts with a temporary filesystem (see `DEPLOY.md`)
- `cookie-session` (sessions live in a signed cookie, no server-side store
  needed) + `bcryptjs` for password hashing

## Running it locally

```bash
npm install
cp .env.example .env   # then edit SESSION_SECRET to a random string
npm start
```

Visit `http://localhost:3000`. With `TURSO_DATABASE_URL` left blank in
`.env`, the app automatically uses a local database file at `data/app.db`
— no Turso account needed just to try it out.

For auto-restart on changes during development:

```bash
npm run dev
```

## What's included

- **Home (`/`)** — hero, feature highlights, call to action.
- **Register (`/register`) / Log in (`/login`)** — real accounts, hashed
  passwords, server-side validation, friendly error messages.
- **Profile (`/profile`)** — protected page; shows your username, email,
  join date, and an editable bio. Redirects to `/login` if you're not
  signed in.
- **Contact (`/contact`)** — validated form; messages are saved to the
  `messages` table in the database.
- Responsive layout with a mobile nav menu, down to small phone widths.

## Deploying it for free with a custom domain

See **`DEPLOY.md`** for full step-by-step instructions (Render + Turso,
both free, no credit card). Short version: push this to GitHub, create a
free Turso database, create a free Render web service from the repo, add
the Turso credentials as environment variables, then attach your domain in
Render's dashboard.

## Notes / next steps

- Contact messages are stored in the database rather than emailed. If you
  want them emailed to you, swap the `INSERT` in the `/contact` route in
  `server.js` for a call to a mail service (e.g. Resend, Postmark, or
  Nodemailer with SMTP credentials).
- `SESSION_SECRET` in `.env` should be a long random string in production —
  don't ship the example value.
- Any Node host works, not just Render — Railway, Fly.io, or a VPS are all
  fine too. The Turso-backed database and cookie-based sessions mean none
  of them need persistent disk, which keeps the free-tier options open.
