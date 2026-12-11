require('dotenv').config();
const express = require('express');
const cookieSession = require('cookie-session');
const path = require('path');
const bcrypt = require('bcryptjs');

const { client: db, ready } = require('./db');
const { requireLogin } = require('./middleware/auth');
const { timeAgo, avatarHue } = require('./utils');

const app = express();
const PORT = process.env.PORT || 3000;

// Wrap an async route handler so thrown errors reach Express's error handler
// instead of crashing the process or hanging the request.
const asyncHandler = (fn) => (req, res, next) => fn(req, res, next).catch(next);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1); // needed behind Render/Railway's proxy for secure cookies

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Sessions live entirely in a signed, httpOnly cookie — no server-side
// store, so nothing is lost on a restart, redeploy, or free-tier spin-down.
app.use(cookieSession({
  name: 'session',
  keys: [process.env.SESSION_SECRET || 'understory-dev-secret-change-me'],
  maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
}));

// Make current user + one-shot flash messages + helpers available in every view
app.use(asyncHandler(async (req, res, next) => {
  res.locals.currentUser = null;
  if (req.session.userId) {
    const result = await db.execute({
      sql: 'SELECT id, username, email, bio, created_at FROM users WHERE id = ?',
      args: [req.session.userId],
    });
    res.locals.currentUser = result.rows[0] || null;
  }
  res.locals.flashError = req.session.flashError || null;
  res.locals.flashSuccess = req.session.flashSuccess || null;
  res.locals.timeAgo = timeAgo;
  res.locals.avatarHue = avatarHue;
  delete req.session.flashError;
  delete req.session.flashSuccess;
  next();
}));

// ---------- Pages ----------

app.get('/', (req, res) => {
  res.render('home', { title: 'Home' });
});

app.get('/contact', (req, res) => {
  res.render('contact', { title: 'Contact' });
});

app.post('/contact', asyncHandler(async (req, res) => {
  const { name, email, message } = req.body;
  if (!name || !email || !message) {
    req.session.flashError = 'Please fill in every field before sending.';
    return res.redirect('/contact');
  }
  await db.execute({
    sql: 'INSERT INTO messages (name, email, message) VALUES (?, ?, ?)',
    args: [name.trim().slice(0, 100), email.trim().slice(0, 150), message.trim().slice(0, 2000)],
  });
  req.session.flashSuccess = "Thanks — your message is in. We'll get back to you soon.";
  res.redirect('/contact');
}));

// ---------- Auth ----------

app.get('/register', (req, res) => {
  if (req.session.userId) return res.redirect('/profile');
  res.render('register', { title: 'Register' });
});

app.post('/register', asyncHandler(async (req, res) => {
  const { username, email, password, confirmPassword } = req.body;

  if (!username || !email || !password || !confirmPassword) {
    req.session.flashError = 'All fields are required.';
    return res.redirect('/register');
  }
  if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
    req.session.flashError = 'Usernames must be 3-30 characters: letters, numbers, underscores only.';
    return res.redirect('/register');
  }
  if (password !== confirmPassword) {
    req.session.flashError = 'Passwords do not match.';
    return res.redirect('/register');
  }
  if (password.length < 8) {
    req.session.flashError = 'Password must be at least 8 characters.';
    return res.redirect('/register');
  }

  const cleanEmail = email.trim().toLowerCase();

  const existing = await db.execute({
    sql: 'SELECT id FROM users WHERE username = ? OR email = ?',
    args: [username, cleanEmail],
  });
  if (existing.rows.length > 0) {
    req.session.flashError = 'That username or email is already taken.';
    return res.redirect('/register');
  }

  const hash = bcrypt.hashSync(password, 10);
  const info = await db.execute({
    sql: 'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
    args: [username, cleanEmail, hash],
  });

  req.session.userId = Number(info.lastInsertRowid);
  req.session.flashSuccess = `Welcome, ${username}.`;
  res.redirect('/feed');
}));

app.get('/login', (req, res) => {
  if (req.session.userId) return res.redirect('/profile');
  res.render('login', { title: 'Log In' });
});

app.post('/login', asyncHandler(async (req, res) => {
  const { identifier, password } = req.body;
  if (!identifier || !password) {
    req.session.flashError = 'Enter your username/email and password.';
    return res.redirect('/login');
  }

  const clean = identifier.trim();
  const result = await db.execute({
    sql: 'SELECT * FROM users WHERE username = ? OR email = ?',
    args: [clean, clean.toLowerCase()],
  });
  const user = result.rows[0];

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    req.session.flashError = 'Incorrect username/email or password.';
    return res.redirect('/login');
  }

  req.session.userId = Number(user.id);
  res.redirect('/feed');
}));

app.post('/logout', (req, res) => {
  req.session = null;
  res.redirect('/');
});

// ---------- Profile ----------

app.get('/profile', requireLogin, (req, res) => {
  res.render('profile', { title: 'Profile' });
});

app.post('/profile', requireLogin, asyncHandler(async (req, res) => {
  const bio = (req.body.bio || '').trim().slice(0, 500);
  await db.execute({
    sql: 'UPDATE users SET bio = ? WHERE id = ?',
    args: [bio, req.session.userId],
  });
  req.session.flashSuccess = 'Profile updated.';
  res.redirect('/profile');
}));

// ---------- Feed ----------

// Pulls every post with its author, like count, and whether the current
// viewer has liked it, newest first.
async function loadFeed(viewerId) {
  const result = await db.execute({
    sql: `
      SELECT
        posts.id,
        posts.content,
        posts.created_at,
        posts.user_id,
        users.username,
        (SELECT COUNT(*) FROM likes WHERE likes.post_id = posts.id) AS like_count,
        EXISTS(
          SELECT 1 FROM likes WHERE likes.post_id = posts.id AND likes.user_id = ?
        ) AS liked_by_viewer
      FROM posts
      JOIN users ON users.id = posts.user_id
      ORDER BY posts.created_at DESC, posts.id DESC
      LIMIT 100
    `,
    args: [viewerId || 0],
  });
  return result.rows;
}

app.get('/feed', asyncHandler(async (req, res) => {
  const posts = await loadFeed(req.session.userId);
  res.render('feed', { title: 'Feed', posts });
}));

app.post('/posts', requireLogin, asyncHandler(async (req, res) => {
  const content = (req.body.content || '').trim().slice(0, 280);
  if (!content) {
    req.session.flashError = "A post can't be empty.";
    return res.redirect('/feed');
  }
  await db.execute({
    sql: 'INSERT INTO posts (user_id, content) VALUES (?, ?)',
    args: [req.session.userId, content],
  });
  res.redirect('/feed');
}));

app.post('/posts/:id/delete', requireLogin, asyncHandler(async (req, res) => {
  const postId = Number(req.params.id);
  const owned = await db.execute({
    sql: 'SELECT id FROM posts WHERE id = ? AND user_id = ?',
    args: [postId, req.session.userId],
  });
  if (owned.rows.length === 0) {
    req.session.flashError = "That post couldn't be deleted.";
    return res.redirect('/feed');
  }
  await db.execute({ sql: 'DELETE FROM likes WHERE post_id = ?', args: [postId] });
  await db.execute({ sql: 'DELETE FROM posts WHERE id = ?', args: [postId] });
  res.redirect('/feed');
}));

// Toggle like. Responds with JSON for the fetch-based UI in main.js, and
// falls back to a redirect if JS is unavailable (progressive enhancement).
app.post('/posts/:id/like', requireLogin, asyncHandler(async (req, res) => {
  const postId = Number(req.params.id);
  const userId = req.session.userId;

  const existing = await db.execute({
    sql: 'SELECT 1 FROM likes WHERE post_id = ? AND user_id = ?',
    args: [postId, userId],
  });

  let liked;
  if (existing.rows.length > 0) {
    await db.execute({ sql: 'DELETE FROM likes WHERE post_id = ? AND user_id = ?', args: [postId, userId] });
    liked = false;
  } else {
    await db.execute({ sql: 'INSERT INTO likes (post_id, user_id) VALUES (?, ?)', args: [postId, userId] });
    liked = true;
  }

  const countResult = await db.execute({
    sql: 'SELECT COUNT(*) AS count FROM likes WHERE post_id = ?',
    args: [postId],
  });
  const count = Number(countResult.rows[0].count);

  if (req.headers.accept && req.headers.accept.includes('application/json')) {
    return res.json({ liked, count });
  }
  res.redirect('/feed');
}));

// ---------- 404 ----------

app.use((req, res) => {
  res.status(404).render('404', { title: 'Not Found' });
});

// ---------- Error handler ----------

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).send('Something went wrong. Please try again.');
});

ready
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Understory running at http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize the database:', err);
    process.exit(1);
  });
