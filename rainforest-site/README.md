# Understory

A dark, rainforest-inspired social feed: real accounts, a live post feed
with likes, a profile page, and a working contact form.

## Stack

- Node.js + Express 5
- EJS templates (server-rendered, no build step)
- SQLite-compatible database via `@libsql/client` for users, posts, likes,
  and contact messages — works against a local file for development, or a
  free hosted [Turso](https://turso.tech) database in production so data
  survives restarts even on hosts with a temporary filesystem (see
  `DEPLOY.md`)
- `cookie-session` (sessions live in a signed cookie, no server-side store
  needed) + `bcryptjs` for password hashing
- A small amount of vanilla JS (`public/js/main.js`) for the mobile nav,
  the composer's character count, and toggling likes without a full page
  reload. No build step, no framework.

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
- **Feed (`/feed`)** — a live, newest-first feed. Logged-in users can post
  (280 character limit), like/unlike any post with an instant response (no
  page reload), and delete their own posts. Visitors can read the feed and
  like-counts without an account, but need one to post or like.
- **Register (`/register`) / Log in (`/login`)** — real accounts, hashed
  passwords, server-side validation, friendly error messages.
- **Profile (`/profile`)** — protected page; shows your username, email,
  join date, and an editable bio. Redirects to `/login` if you're not
  signed in.
- **Contact (`/contact`)** — validated form; messages are saved to the
  `messages` table in the database.
- Responsive layout with a mobile nav menu, down to small phone widths.
  Avatars are colored per-username (not one flat color for everyone).

## Data model

Four tables, created automatically on first run (see `db.js`):

- `users` — accounts
- `messages` — contact form submissions
- `posts` — feed posts (`user_id`, `content`, `created_at`)
- `likes` — one row per (post, user) like, used both to toggle and to
  count likes per post

## Deploying it for free with a custom domain

See **`DEPLOY.md`** for full step-by-step instructions (Render + Turso,
both free, no credit card). Short version: push this to GitHub, create a
free Turso database, create a free web service from the repo (Render or
Railway both work), add the Turso credentials as environment variables,
then attach your domain.

## Notes / next steps

- Contact messages are stored in the database rather than emailed. If you
  want them emailed to you, swap the `INSERT` in the `/contact` route in
  `server.js` for a call to a mail service (e.g. Resend, Postmark, or
  Nodemailer with SMTP credentials).
- `SESSION_SECRET` in `.env` should be a long random string in production —
  don't ship the example value.
- The feed currently shows everyone's posts in one global timeline (no
  following/followers yet). Adding a `follows` table and filtering the
  feed query to followed users + yourself would be the natural next step.
- Any Node host works, not just Render — Railway, Fly.io, or a VPS are all
  fine too. The Turso-backed database and cookie-based sessions mean none
  of them need persistent disk, which keeps the free-tier options open.
