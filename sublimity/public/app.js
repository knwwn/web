const $ = (id) => document.getElementById(id);

/* ---------- Theme engine (customization) ----------
   Picking a color doesn't just recolor buttons — it derives a full palette
   (background, surface, borders, muted text, page text) from that color's
   hue, and sets every one of those as a CSS custom property on the root
   element. Inline styles set via JS always win over stylesheet rules
   (including the prefers-color-scheme media query), so this reliably
   overrides the whole theme regardless of the visitor's system setting. */

const ACCENT_KEY = "sublimity-accent";

function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h, s;
  const l = (max + min) / 2;
  if (max === min) {
    h = s = 0;
  } else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4;
    }
    h /= 6;
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

function contrastTextColor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? "#1c1c1a" : "#fafaf9";
}

function applyAccent(hex) {
  const [h, s] = hexToHsl(hex);
  const sat = Math.min(s, 45); // capped so very saturated picks don't make the background neon

  const root = document.documentElement.style;
  root.setProperty("--accent", hex);
  root.setProperty("--accent-text", contrastTextColor(hex));
  root.setProperty("--bg", `hsl(${h} ${Math.min(sat, 30)}% 7%)`);
  root.setProperty("--surface", `hsl(${h} ${Math.min(sat, 28)}% 13%)`);
  root.setProperty("--surface-glass", `hsla(${h}, ${Math.min(sat, 28)}%, 13%, 0.6)`);
  root.setProperty("--border", `hsl(${h} ${Math.min(sat, 24)}% 23%)`);
  root.setProperty("--muted", `hsl(${h} ${Math.min(sat, 14)}% 62%)`);
  root.setProperty("--text", `hsl(${h} 8% 95%)`);
  root.setProperty("color-scheme", "dark");

  document.querySelectorAll(".swatch[data-color]").forEach((btn) => {
    const isActive = btn.dataset.color.toLowerCase() === hex.toLowerCase();
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
  const picker = $("accent-picker");
  if (picker) picker.value = hex;
}

function loadAccent() {
  const saved = localStorage.getItem(ACCENT_KEY);
  if (saved) applyAccent(saved);
}

function initAccentControls() {
  document.querySelectorAll(".swatch[data-color]").forEach((btn) => {
    btn.onclick = () => {
      const color = btn.dataset.color;
      applyAccent(color);
      localStorage.setItem(ACCENT_KEY, color);
    };
  });
  const picker = $("accent-picker");
  if (picker) {
    // Both events, on purpose: 'input' fires live while dragging in Chrome/Firefox,
    // but some browsers (notably Safari) only reliably fire 'change' on commit —
    // listening to both is what makes this consistent everywhere.
    const onPick = (e) => {
      applyAccent(e.target.value);
      localStorage.setItem(ACCENT_KEY, e.target.value);
    };
    picker.oninput = onPick;
    picker.onchange = onPick;
  }
}

loadAccent();

let pollTimer = null; // polls for new posts while the Feed is open

const views = {
  home: $("view-home"),
  auth: $("view-auth"),
  app: $("view-app"),
};

function showView(name) {
  if (name !== "app") clearInterval(pollTimer);
  Object.values(views).forEach((v) => v.classList.add("hidden"));
  views[name].classList.remove("hidden");
}

async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    credentials: "same-origin",
    headers: options.body instanceof FormData ? {} : { "Content-Type": "application/json" },
    ...options,
  });
  let data = {};
  try { data = await res.json(); } catch (_) {}
  if (res.status === 401 && !path.startsWith("/auth/")) {
    currentUser = null;
    showView("home"); // session expired: send the visitor back to the start
  }
  if (!res.ok) throw new Error(data.error || "Request failed.");
  return data;
}

/* ---------- Home → Auth ---------- */

let authMode = "login";

function openAuth(mode) {
  authMode = mode;
  $("auth-title").textContent = mode === "login" ? "Log in" : "Sign up";
  $("auth-switch-text").textContent = mode === "login" ? "Don't have an account?" : "Already have an account?";
  $("auth-switch").textContent = mode === "login" ? "Sign up" : "Log in";
  $("auth-error").classList.add("hidden");
  $("auth-form").reset();
  showView("auth");
}

$("home-login").onclick = () => openAuth("login");
$("home-signup").onclick = () => openAuth("signup");
$("auth-back").onclick = (e) => { e.preventDefault(); showView("home"); };
$("auth-switch").onclick = (e) => { e.preventDefault(); openAuth(authMode === "login" ? "signup" : "login"); };

$("auth-form").onsubmit = async (e) => {
  e.preventDefault();
  const username = $("auth-username").value.trim();
  const password = $("auth-password").value;
  const errEl = $("auth-error");
  errEl.classList.add("hidden");

  try {
    await api(`/auth/${authMode}`, { method: "POST", body: JSON.stringify({ username, password }) });
    await enterApp();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  }
};

/* ---------- App shell ---------- */

function showFormError(id, message) {
  const el = $(id);
  if (!message) { el.classList.add("hidden"); return; }
  el.textContent = message;
  el.classList.remove("hidden");
}

const panels = { home: $("panel-home"), messages: $("panel-messages"), profile: $("panel-profile") };
const navLinks = { home: $("nav-home"), messages: $("nav-messages"), profile: $("nav-profile") };

function showPanel(name) {
  Object.entries(panels).forEach(([key, el]) => el.classList.toggle("hidden", key !== name));
  Object.entries(navLinks).forEach(([key, el]) => el.classList.toggle("active", key === name));
  const active = panels[name];
  active.classList.remove("panel-anim");
  void active.offsetWidth; // forces reflow so the animation replays every switch, not just once
  active.classList.add("panel-anim");
  clearInterval(pollTimer);
  if (name === "messages") pollTimer = setInterval(checkNew, 30000);
  if (name === "home") loadHome();
  if (name === "profile") loadProfile();
  if (name === "messages") loadMessages();
}

function animateNumber(el, target, duration = 600) {
  const start = performance.now();
  function tick(now) {
    const progress = Math.min((now - start) / duration, 1);
    el.textContent = Math.round(progress * target);
    if (progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

$("nav-home").onclick = (e) => { e.preventDefault(); showPanel("home"); };
$("nav-messages").onclick = (e) => { e.preventDefault(); showPanel("messages"); };
$("nav-profile").onclick = (e) => { e.preventDefault(); showPanel("profile"); };
$("nav-logout").onclick = async (e) => {
  e.preventDefault();
  await api("/auth/logout", { method: "POST" });
  showView("home");
};
$("shortcut-messages").onclick = () => showPanel("messages");
$("shortcut-profile").onclick = () => showPanel("profile");

let currentUser = null; // cached after login/boot so the feed knows which posts are "yours"

async function fetchMe() {
  currentUser = await api("/me");
  return currentUser;
}

async function enterApp() {
  showView("app");
  showPanel("home"); // always lands here — the stable "go back to anytime" screen
}

async function loadHome() {
  const [me, messages, stats] = await Promise.all([fetchMe(), api("/messages?limit=5"), api("/stats")]);

  $("home-greeting").textContent = `Hey, ${me.username}.`;
  const joined = parseDbDate(me.created_at).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  $("home-meta").textContent = `On Sublimity since ${joined}.`;

  animateNumber($("stat-count"), stats.mine);
  animateNumber($("stat-total"), stats.total);

  const recent = $("home-recent");
  recent.innerHTML = "";
  if (messages.length === 0) {
    const li = document.createElement("li");
    li.className = "muted small recent-empty";
    li.textContent = "Nothing posted yet — be the first.";
    recent.appendChild(li);
  } else {
    messages.slice(0, 5).forEach((m) => recent.appendChild(buildRecentItem(m)));
  }
}

function buildRecentItem(m) {
  const li = document.createElement("li");
  li.className = "recent-item";
  li.onclick = () => showPanel("messages");

  const avatar = document.createElement("img");
  avatar.className = "recent-avatar";
  avatar.alt = `${m.username}'s profile picture`;
  avatar.src = m.pfp || defaultAvatar();

  const body = document.createElement("div");
  body.className = "recent-body";
  const author = document.createElement("span");
  author.className = "recent-author";
  author.textContent = m.username; // textContent — never innerHTML
  const snippet = document.createElement("span");
  snippet.className = "recent-snippet";
  snippet.textContent = m.content.length > 60 ? m.content.slice(0, 60) + "…" : m.content;

  body.appendChild(author);
  body.appendChild(snippet);
  li.appendChild(avatar);
  li.appendChild(body);
  return li;
}

$("home-compose-input").oninput = (e) => {
  $("home-compose-count").textContent = `${e.target.value.length} / 1000`;
};

$("home-compose-form").onsubmit = async (e) => {
  e.preventDefault();
  const input = $("home-compose-input");
  const content = input.value.trim();
  if (!content) return;
  try {
    await api("/messages", { method: "POST", body: JSON.stringify({ content }) });
    input.value = "";
    $("home-compose-count").textContent = "0 / 1000";
    showFormError("home-compose-error", null);
    loadHome();
  } catch (err) {
    showFormError("home-compose-error", err.message);
  }
};

/* ---------- Messages ---------- */

const PAGE_SIZE = 20;

// The DB stores UTC as "YYYY-MM-DD HH:MM:SS"; the "T" makes it parse in every browser.
function parseDbDate(s) {
  return new Date(s.replace(" ", "T") + "Z");
}

function timeAgo(date) {
  const s = Math.round((Date.now() - date.getTime()) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

// Keeps "5m ago" labels fresh without reloading anything.
setInterval(() => {
  document.querySelectorAll("time[data-ts]").forEach((t) => {
    t.textContent = timeAgo(new Date(Number(t.dataset.ts)));
  });
}, 60000);

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

async function loadMessages() {
  if (!currentUser) await fetchMe(); // needed so delete buttons render on the right posts
  const list = $("message-list");
  list.innerHTML = "";
  const messages = await api(`/messages?limit=${PAGE_SIZE}`);
  for (const m of messages) {
    list.appendChild(buildMessageItem(m));
  }
  setLoadMore(messages.length === PAGE_SIZE);
}

function setLoadMore(show) {
  $("load-more").classList.toggle("hidden", !show);
}

$("load-more").onclick = async () => {
  const list = $("message-list");
  const last = list.lastElementChild;
  if (!last) return;
  const btn = $("load-more");
  btn.disabled = true;
  try {
    const older = await api(`/messages?limit=${PAGE_SIZE}&before=${last.dataset.id}`);
    for (const m of older) list.appendChild(buildMessageItem(m));
    setLoadMore(older.length === PAGE_SIZE);
  } catch (err) {
    showFormError("message-error", err.message);
  } finally {
    btn.disabled = false;
  }
};

// Runs every 30s while the Feed is open: adds posts newer than the top one.
async function checkNew() {
  if (document.hidden) return;
  try {
    const latest = await api(`/messages?limit=${PAGE_SIZE}`);
    const list = $("message-list");
    const topId = list.firstElementChild ? Number(list.firstElementChild.dataset.id) : 0;
    const fresh = latest.filter((m) => m.id > topId).reverse(); // oldest first, so the newest ends on top
    for (const m of fresh) list.insertBefore(buildMessageItem(m), list.firstChild);
  } catch (_) { /* a missed poll is harmless; the next one will catch up */ }
}

function buildMessageItem(m) {
  const li = document.createElement("li");
  li.className = "feed-item";
  li.dataset.id = m.id;

  const avatar = document.createElement("img");
  avatar.className = "feed-avatar";
  avatar.alt = `${m.username}'s profile picture`;
  avatar.src = m.pfp || defaultAvatar();

  const body = document.createElement("div");
  body.className = "feed-body";

  const head = document.createElement("div");
  head.className = "feed-head";
  const author = document.createElement("span");
  author.className = "feed-author";
  author.textContent = m.username; // textContent — never innerHTML
  const time = document.createElement("time");
  const posted = parseDbDate(m.created_at);
  time.dataset.ts = posted.getTime();
  time.dateTime = posted.toISOString();
  time.title = posted.toLocaleString(); // hover for the exact time
  time.textContent = timeAgo(posted);
  head.appendChild(author);
  head.appendChild(time);

  const content = document.createElement("div");
  content.className = "feed-content";
  content.textContent = m.content; // textContent — never innerHTML — so post text can't inject markup

  const actions = document.createElement("div");
  actions.className = "feed-actions";

  const like = document.createElement("button");
  like.type = "button";
  like.className = "like-btn" + (m.liked ? " liked" : "");
  like.innerHTML = `<span class="heart" aria-hidden="true">♥</span><span class="like-count">${Number(m.like_count)}</span>`;
  like.setAttribute("aria-label", "Like this post");
  like.setAttribute("aria-pressed", m.liked ? "true" : "false");
  like.onclick = () => toggleLike(m.id, like);
  actions.appendChild(like);

  body.appendChild(head);
  body.appendChild(content);
  body.appendChild(actions);
  li.appendChild(avatar);
  li.appendChild(body);

  // Only the author sees a delete control — the server enforces this too,
  // so hiding it here is a UX nicety, not the actual security boundary.
  if (currentUser && m.user_id === currentUser.id) {
    const del = document.createElement("button");
    del.className = "msg-delete";
    del.type = "button";
    del.title = "Delete this post";
    del.setAttribute("aria-label", "Delete this post");
    del.textContent = "✕";
    del.onclick = () => deleteMessage(m.id, li);
    li.appendChild(del);
  }

  return li;
}

async function toggleLike(id, btn) {
  btn.disabled = true;
  try {
    const result = await api(`/messages/${id}/like`, { method: "POST" });
    btn.classList.toggle("liked", result.liked);
    btn.setAttribute("aria-pressed", result.liked ? "true" : "false");
    btn.querySelector(".like-count").textContent = result.count;
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
  }
}

async function deleteMessage(id, li) {
  if (!confirm("Delete this note? This can't be undone.")) return;
  try {
    await api(`/messages/${id}`, { method: "DELETE" });
    li.remove();
  } catch (err) {
    alert(err.message);
  }
}

$("message-input").oninput = (e) => {
  $("message-count").textContent = `${e.target.value.length} / 1000`;
};

$("message-form").onsubmit = async (e) => {
  e.preventDefault();
  const input = $("message-input");
  const content = input.value.trim();
  if (!content) return;
  try {
    await api("/messages", { method: "POST", body: JSON.stringify({ content }) });
    input.value = "";
    $("message-count").textContent = "0 / 1000";
    showFormError("message-error", null);
    loadMessages();
  } catch (err) {
    showFormError("message-error", err.message);
  }
};

/* ---------- Profile ---------- */

async function loadProfile() {
  const me = await fetchMe();
  $("profile-username").textContent = me.username;
  $("bio-input").value = me.bio || "";
  $("bio-count").textContent = `${(me.bio || "").length} / 280`;
  $("pfp-img").src = me.pfp || defaultAvatar();
  setBioDisplay(me.bio || "");
  closeEdit();
  initAccentControls();
  loadAccent(); // re-mark the active swatch now that the swatches exist in the DOM
}

function setBioDisplay(bio) {
  const el = $("bio-display");
  el.textContent = bio; // textContent, not innerHTML — bio can't inject markup
  el.classList.toggle("empty", bio.length === 0);
}

function openEdit() {
  $("profile-edit").classList.remove("hidden");
  $("edit-toggle").textContent = "Cancel";
  $("edit-toggle").classList.add("active");
  $("bio-input").focus();
}

function closeEdit() {
  $("profile-edit").classList.add("hidden");
  $("edit-toggle").textContent = "Edit profile";
  $("edit-toggle").classList.remove("active");
}

$("edit-toggle").onclick = () => {
  const isOpen = !$("profile-edit").classList.contains("hidden");
  if (isOpen) closeEdit(); else openEdit();
};

function defaultAvatar() {
  return (
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="100%" height="100%" fill="#d8d4cb"/></svg>`
    )
  );
}

$("bio-input").oninput = (e) => {
  $("bio-count").textContent = `${e.target.value.length} / 280`;
};

$("bio-save").onclick = async () => {
  const bio = $("bio-input").value;
  const status = $("profile-status");
  try {
    await api("/me/bio", { method: "PUT", body: JSON.stringify({ bio }) });
    setBioDisplay(bio);
    closeEdit();
  } catch (err) {
    status.textContent = err.message;
    status.classList.remove("hidden");
    setTimeout(() => status.classList.add("hidden"), 2500);
  }
};

$("pfp-button").onclick = () => $("pfp-input").click();

$("pfp-input").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const formData = new FormData();
  formData.append("pfp", file);
  try {
    const result = await api("/me/pfp", { method: "POST", body: formData });
    $("pfp-img").src = result.pfp;
  } catch (err) {
    alert(err.message);
  }
};

/* ---------- Boot ---------- */

(async function boot() {
  try {
    await fetchMe();
    await enterApp();
  } catch (_) {
    showView("home");
  }
})();
