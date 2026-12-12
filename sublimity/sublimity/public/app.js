const $ = (id) => document.getElementById(id);

/* ---------- Appearance ----------
   Two independent, user-saved things live here, both stored in this browser:
   1. "bg" — the small banner shown on your Profile and the Home card.
   2. "siteBg" — the background behind the whole site.
   Accent/UI color is NOT customizable anymore — it's fixed black (light mode)
   / white (dark mode) in style.css, flipped by the theme toggle below. */

const LS = { glass: "sublimity-glass", bg: "sublimity-bg", siteBg: "sublimity-sitebg" };

const BG_PRESETS = {
  blue: ["Blue", "#1d4ed8"],
  red: ["Red", "#dc2626"],
  white: ["White", "#ffffff"],
  black: ["Black", "#000000"],
};

const DEFAULT_BG = { type: "preset", value: "blue", blur: 0, dim: 0 };
const DEFAULT_SITE_BG = { type: "none", value: null, blur: 0, dim: 0 };

let bg = { ...DEFAULT_BG };
let bgImageUrl = null;
let siteBg = { ...DEFAULT_SITE_BG };
let siteBgImageUrl = null;

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
};

function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("sublimity", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("kv");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("kv", mode);
      const req = fn(tx.objectStore("kv"));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
    };
  });
}

function setGlass(mode) {
  document.documentElement.dataset.glass = mode;
  $("theme-toggle").setAttribute("aria-pressed", String(mode === "dark"));
}

/* ----- Banner (Profile banner + Home "Your backdrop" card) ----- */

function saveBg() { store.set(LS.bg, JSON.stringify(bg)); }

function setBgStatus(msg) {
  const el = $("bg-status");
  el.textContent = msg;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 6000);
}

function updateBackdropLabel() {
  const el = $("home-backdrop-label");
  if (!el) return;
  if (bg.type === "preset" && BG_PRESETS[bg.value]) el.textContent = BG_PRESETS[bg.value][0];
  else if (bg.type === "color") el.textContent = "Custom color";
  else if (bg.type === "image") el.textContent = "Your photo";
  else el.textContent = BG_PRESETS.blue[0];
}

function applyBackground() {
  let css = BG_PRESETS.blue[1];
  if (bg.type === "preset" && BG_PRESETS[bg.value]) css = BG_PRESETS[bg.value][1];
  else if (bg.type === "color") css = bg.value;
  else if (bg.type === "image" && bgImageUrl) css = `url("${bgImageUrl}") center / cover no-repeat`;
  const root = document.documentElement.style;
  root.setProperty("--bg-art", css);
  root.setProperty("--bg-blur", bg.blur + "px");
  root.setProperty("--bg-dim", bg.dim / 100);
  $("bg-blur").value = bg.blur;
  $("bg-dim-range").value = bg.dim;
  document.querySelectorAll("#bg-grid .bg-opt").forEach((b) => b.classList.toggle("active", bg.type === "preset" && b.dataset.key === bg.value));
  updateBackdropLabel();
}

/* ----- Website background (Settings > Website background) ----- */

function saveSiteBg() { store.set(LS.siteBg, JSON.stringify(siteBg)); }

function setSiteBgStatus(msg) {
  const el = $("site-bg-status");
  el.textContent = msg;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 6000);
}

function applySiteBackground() {
  let css = "none";
  if (siteBg.type === "preset" && BG_PRESETS[siteBg.value]) css = BG_PRESETS[siteBg.value][1];
  else if (siteBg.type === "color") css = siteBg.value;
  else if (siteBg.type === "image" && siteBgImageUrl) css = `url("${siteBgImageUrl}") center / cover no-repeat`;
  const root = document.documentElement.style;
  root.setProperty("--site-bg-art", css);
  root.setProperty("--site-bg-blur", siteBg.blur + "px");
  root.setProperty("--site-bg-dim", siteBg.dim / 100);
  $("site-bg-blur").value = siteBg.blur;
  $("site-bg-dim-range").value = siteBg.dim;
  document.querySelectorAll("#site-bg-grid .bg-opt").forEach((b) => b.classList.toggle("active", siteBg.type === "preset" && b.dataset.key === siteBg.value));
}

// Shrinks an uploaded image so it fits comfortably in storage.
function downscale(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Couldn't read that file."));
    reader.onload = () => {
      const img = new Image();
      // Without this, a format the browser can't decode (e.g. HEIC/HEIF straight
      // off an iPhone) fires this handler — reject instead of hanging forever.
      img.onerror = () => reject(new Error("Couldn't read that image — try a JPG or PNG."));
      img.onload = () => {
        // Guarded: if drawImage/toDataURL ever throws here, it happens inside an
        // async image-load callback, outside the try/catch an await would give
        // it — without this the promise would just hang with no error shown.
        try {
          const k = Math.min(1, 1920 / Math.max(img.width, img.height));
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * k);
          c.height = Math.round(img.height * k);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL("image/jpeg", 0.85));
        } catch (err) {
          reject(new Error("Couldn't process that image."));
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function buildPresetGrid(gridEl, onPick) {
  Object.entries(BG_PRESETS).forEach(([key, [name, color]]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "bg-opt";
    b.dataset.key = key;
    b.setAttribute("aria-label", `${name} background`);

    const swatch = document.createElement("span");
    swatch.className = "bg-opt-swatch";
    swatch.style.background = color;

    const label = document.createElement("span");
    label.className = "bg-opt-label";
    label.textContent = name;

    b.append(swatch, label);
    b.onclick = () => onPick(key);
    gridEl.appendChild(b);
  });
}

function initSettings() {
  buildPresetGrid($("bg-grid"), (key) => { bg = { ...bg, type: "preset", value: key }; saveBg(); applyBackground(); });
  buildPresetGrid($("site-bg-grid"), (key) => { siteBg = { ...siteBg, type: "preset", value: key }; saveSiteBg(); applySiteBackground(); });

  $("bg-blur").oninput = (e) => { bg.blur = +e.target.value; saveBg(); applyBackground(); };
  $("bg-dim-range").oninput = (e) => { bg.dim = +e.target.value; saveBg(); applyBackground(); };
  $("bg-color").oninput = (e) => { bg = { ...bg, type: "color", value: e.target.value }; saveBg(); applyBackground(); };
  $("bg-reset").onclick = () => {
    bg = { ...DEFAULT_BG };
    bgImageUrl = null;
    saveBg();
    idb("readwrite", (s) => s.delete("bg-image")).catch(() => {});
    applyBackground();
  };
  $("bg-upload").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return setBgStatus("Please choose an image file.");
    if (file.size > 15 * 1024 * 1024) return setBgStatus("That image is over 15MB. Try a smaller one.");
    try {
      bgImageUrl = await downscale(file);
      bg = { ...bg, type: "image" };
      saveBg();
      applyBackground();
      await idb("readwrite", (s) => s.put(bgImageUrl, "bg-image"));
    } catch (err) {
      console.error("Banner upload failed:", err);
      setBgStatus(err.message && err.message.startsWith("Couldn't") ? err.message : "Applied for now, but it couldn't be saved for next time.");
    }
  };

  $("site-bg-blur").oninput = (e) => { siteBg.blur = +e.target.value; saveSiteBg(); applySiteBackground(); };
  $("site-bg-dim-range").oninput = (e) => { siteBg.dim = +e.target.value; saveSiteBg(); applySiteBackground(); };
  $("site-bg-color").oninput = (e) => { siteBg = { ...siteBg, type: "color", value: e.target.value }; saveSiteBg(); applySiteBackground(); };
  $("site-bg-reset").onclick = () => {
    siteBg = { ...DEFAULT_SITE_BG };
    siteBgImageUrl = null;
    saveSiteBg();
    idb("readwrite", (s) => s.delete("site-bg-image")).catch(() => {});
    applySiteBackground();
  };
  $("site-bg-upload").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return setSiteBgStatus("Please choose an image file.");
    if (file.size > 15 * 1024 * 1024) return setSiteBgStatus("That image is over 15MB. Try a smaller one.");
    try {
      siteBgImageUrl = await downscale(file);
      siteBg = { ...siteBg, type: "image" };
      saveSiteBg();
      applySiteBackground();
      await idb("readwrite", (s) => s.put(siteBgImageUrl, "site-bg-image"));
    } catch (err) {
      console.error("Site background upload failed:", err);
      setSiteBgStatus(err.message && err.message.startsWith("Couldn't") ? err.message : "Applied for now, but it couldn't be saved for next time.");
    }
  };

  // Clicking the banner itself (on Profile, or the little thumb on Home) opens
  // the same file picker as Settings > Banner > Upload photo.
  $("profile-banner-btn").onclick = () => $("bg-upload").click();
  $("home-backdrop-thumb").onclick = () => $("bg-upload").click();

  $("theme-toggle").onclick = () => {
    const next = document.documentElement.dataset.glass === "dark" ? "light" : "dark";
    setGlass(next);
    store.set(LS.glass, next);
  };
}

function loadAppearance() {
  try {
    const saved = JSON.parse(store.get(LS.bg));
    if (saved && saved.type) bg = { ...DEFAULT_BG, ...saved };
  } catch (_) {}
  try {
    const savedSite = JSON.parse(store.get(LS.siteBg));
    if (savedSite && savedSite.type) siteBg = { ...DEFAULT_SITE_BG, ...savedSite };
  } catch (_) {}

  setGlass(store.get(LS.glass) === "dark" ? "dark" : "light");
  applyBackground();
  applySiteBackground();

  if (bg.type === "image") {
    idb("readonly", (s) => s.get("bg-image"))
      .then((url) => {
        if (url) bgImageUrl = url; else bg = { ...DEFAULT_BG };
        applyBackground();
      })
      .catch(() => { bg = { ...DEFAULT_BG }; applyBackground(); });
  }
  if (siteBg.type === "image") {
    idb("readonly", (s) => s.get("site-bg-image"))
      .then((url) => {
        if (url) siteBgImageUrl = url; else siteBg = { ...DEFAULT_SITE_BG };
        applySiteBackground();
      })
      .catch(() => { siteBg = { ...DEFAULT_SITE_BG }; applySiteBackground(); });
  }
}

initSettings();
loadAppearance();

let pollTimer = null; // polls for new posts while the Feed is open

const views = { auth: $("view-auth"), app: $("view-app") };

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
    showView("auth"); // session expired: send the visitor back to the start
  }
  if (!res.ok) throw new Error(data.error || "Request failed.");
  return data;
}

/* ---------- Log in / Sign up ---------- */

let authMode = "login";

function openAuth(mode) {
  authMode = mode;
  $("tab-login").classList.toggle("active", mode === "login");
  $("tab-signup").classList.toggle("active", mode === "signup");
  $("auth-submit").textContent = mode === "login" ? "Log in" : "Create account";
  $("auth-password").autocomplete = mode === "login" ? "current-password" : "new-password";
  $("auth-error").classList.add("hidden");
  $("auth-form").reset();
  showView("auth");
}

$("tab-login").onclick = () => openAuth("login");
$("tab-signup").onclick = () => openAuth("signup");
$("pw-toggle").onclick = () => {
  const input = $("auth-password");
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  $("pw-toggle").setAttribute("aria-label", show ? "Hide password" : "Show password");
};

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

const panels = { home: $("panel-home"), messages: $("panel-messages"), profile: $("panel-profile"), settings: $("panel-settings") };
let activePanel = "home";
let viewingId = null; // whose profile is open: null = your own, otherwise that user's id

function showPanel(name) {
  activePanel = name;
  Object.entries(panels).forEach(([key, el]) => el.classList.toggle("hidden", key !== name));
  // Someone else's profile isn't your "Profile" tab, so don't highlight it.
  const navActive = name === "profile" && viewingId !== null ? null : name;
  document.querySelectorAll("[data-nav]").forEach((el) => el.classList.toggle("active", el.dataset.nav === navActive));
  const active = panels[name];
  active.classList.remove("panel-anim");
  void active.offsetWidth; // forces reflow so the animation replays every switch
  active.classList.add("panel-anim");
  $("view-app").querySelector(".content").scrollTop = 0;
  window.scrollTo(0, 0);

  clearInterval(pollTimer);
  if (name === "home" || name === "messages") {
    pollTimer = setInterval(() => (activePanel === "home" ? loadHome() : checkNew()), 30000);
  }
  if (name === "home") loadHome();
  if (name === "profile") loadProfile();
  if (name === "messages") loadMessages();
}

// Counts up from whatever the number currently shows, so refreshes don't flicker through 0.
function animateNumber(el, target, duration = 500) {
  const from = Number(el.textContent) || 0;
  const start = performance.now();
  function tick(now) {
    const progress = Math.min((now - start) / duration, 1);
    el.textContent = Math.round(from + (target - from) * progress);
    if (progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

document.querySelectorAll("[data-nav]").forEach((el) => {
  el.onclick = () => { viewingId = null; showPanel(el.dataset.nav); };
});

/* ---------- Account menu (avatar dropdown, top right) ---------- */

const avatarToggle = $("avatar-toggle");
const avatarDropdown = $("avatar-dropdown");

function closeAvatarMenu() {
  avatarDropdown.classList.add("hidden");
  avatarToggle.setAttribute("aria-expanded", "false");
}
function toggleAvatarMenu() {
  const willOpen = avatarDropdown.classList.contains("hidden");
  avatarDropdown.classList.toggle("hidden", !willOpen);
  avatarToggle.setAttribute("aria-expanded", String(willOpen));
}

avatarToggle.onclick = (e) => {
  e.stopPropagation();
  toggleAvatarMenu();
};
// Any click inside the dropdown (profile / settings / log out) closes it afterward.
avatarDropdown.addEventListener("click", closeAvatarMenu);
document.addEventListener("click", (e) => {
  if (!avatarDropdown.classList.contains("hidden") && !avatarDropdown.contains(e.target) && e.target !== avatarToggle) {
    closeAvatarMenu();
  }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAvatarMenu(); });

$("nav-logout").onclick = async () => {
  try { await api("/auth/logout", { method: "POST" }); } catch (_) {}
  currentUser = null;
  openAuth("login");
};

let currentUser = null; // cached after login/boot so the feed knows which posts are "yours"

function setAvatars(url) {
  ["top-avatar", "home-compose-avatar", "msg-compose-avatar", "pfp-img"].forEach((id) => { $(id).src = url || defaultAvatar(); });
}

async function fetchMe() {
  currentUser = await api("/me");
  setAvatars(currentUser.pfp);
  return currentUser;
}

async function enterApp() {
  viewingId = null;
  showView("app");
  showPanel("home"); // always lands here — the stable "go back to anytime" screen
}

async function loadHome() {
  const [me, messages, stats] = await Promise.all([fetchMe(), api("/messages?limit=6"), api("/stats")]);

  $("home-greeting").textContent = `Good to have you here, ${me.username}.`;
  animateNumber($("stat-count"), stats.mine);
  animateNumber($("stat-total"), stats.total);

  const feed = $("home-feed");
  feed.replaceChildren(...messages.map(buildMessageItem));

  const recent = $("home-recent");
  recent.replaceChildren();
  if (messages.length === 0) {
    const li = document.createElement("li");
    li.className = "recent-empty";
    li.textContent = "Nothing posted yet. Be the first.";
    recent.appendChild(li);
  } else {
    messages.slice(0, 4).forEach((m) => recent.appendChild(buildRecentItem(m)));
  }
}

function buildRecentItem(m) {
  const li = document.createElement("li");
  li.className = "recent-item";
  li.onclick = () => showPanel("messages");

  const avatar = document.createElement("img");
  avatar.className = "recent-avatar";
  avatar.alt = "";
  avatar.src = m.pfp || defaultAvatar();

  const body = document.createElement("div");
  body.className = "recent-body";
  const author = document.createElement("span");
  author.className = "recent-author";
  author.textContent = m.username; // textContent, never innerHTML
  const what = document.createElement("span");
  what.className = "recent-snippet";
  what.textContent = "posted a new note";
  body.append(author, what);

  const time = document.createElement("span");
  time.className = "recent-time";
  time.textContent = timeAgo(parseDbDate(m.created_at));

  li.append(avatar, body, time);
  return li;
}

$("home-compose-input").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("home-compose-form").requestSubmit(); }
};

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
  makeProfileLink(avatar, m.user_id);

  const body = document.createElement("div");
  body.className = "feed-body";

  const head = document.createElement("div");
  head.className = "feed-head";
  const author = document.createElement("span");
  author.className = "feed-author";
  author.textContent = m.username; // textContent — never innerHTML
  makeProfileLink(author, m.user_id);
  const time = document.createElement("time");
  const posted = parseDbDate(m.created_at);
  time.dataset.ts = posted.getTime();
  time.dateTime = posted.toISOString();
  time.title = posted.toLocaleString(); // hover for the exact time
  time.textContent = timeAgo(posted);
  head.appendChild(author);
  if (m.is_dev) head.appendChild(buildBadge());
  head.appendChild(time);

  const content = document.createElement("div");
  content.className = "feed-content";
  content.textContent = m.content; // textContent — never innerHTML — so post text can't inject markup

  const actions = document.createElement("div");
  actions.className = "feed-actions";

  const like = document.createElement("button");
  like.type = "button";
  like.className = "like-btn" + (m.liked ? " liked" : "");
  like.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-heart"/></svg><span class="like-count">${Number(m.like_count)}</span>`;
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

// The small "Developer" pill shown next to a name (feed + profile).
function buildBadge() {
  const b = document.createElement("span");
  b.className = "badge";
  b.title = "Developer: built Sublimity";
  b.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-star"/></svg>Developer';
  return b;
}

// Makes a name or avatar open that person's profile (mouse and keyboard).
function makeProfileLink(el, userId) {
  el.classList.add("profile-link");
  el.tabIndex = 0;
  el.setAttribute("role", "link");
  el.onclick = () => openProfile(userId);
  el.onkeydown = (e) => { if (e.key === "Enter") openProfile(userId); };
}

function openProfile(userId) {
  const id = Number(userId);
  viewingId = currentUser && id === currentUser.id ? null : id;
  showPanel("profile");
}

function setFollowBtn(following) {
  const b = $("follow-btn");
  b.textContent = following ? "Following" : "Follow";
  b.classList.toggle("following", following);
  b.setAttribute("aria-pressed", String(following));
}

$("follow-btn").onclick = async () => {
  const btn = $("follow-btn");
  btn.disabled = true;
  try {
    const r = await api(`/users/${viewingId}/follow`, { method: "POST" });
    setFollowBtn(r.following);
    $("profile-followers").textContent = r.followers;
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
  }
};

async function loadProfile() {
  const wanted = viewingId; // null = your own profile
  const own = wanted === null;
  $("follow-btn").disabled = true; // so a click can't land on the wrong person mid-load
  try {
    const p = own ? await fetchMe() : await api(`/users/${wanted}`);
    const posts = await api(`/messages?user=${p.id}&limit=${PAGE_SIZE}`);
    if (activePanel !== "profile" || viewingId !== wanted) return; // they clicked elsewhere while this loaded

    panels.profile.classList.toggle("is-other", !own);
    $("profile-username").textContent = p.username;
    $("profile-badges").replaceChildren(...(p.is_dev ? [buildBadge()] : []));
    $("pfp-img").src = p.pfp || defaultAvatar();
    setBioDisplay(p.bio || "");
    $("profile-joined").textContent = "Joined " + parseDbDate(p.created_at).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    $("profile-followers").textContent = Number(p.followers);
    $("profile-following").textContent = Number(p.following);

    // Your profile: edit tools. Someone else's: follow button, and the banner/avatar aren't clickable.
    $("edit-toggle").classList.toggle("hidden", !own);
    $("follow-btn").classList.toggle("hidden", own);
    $("profile-banner-btn").disabled = !own;
    $("pfp-button").disabled = !own;
    if (own) {
      $("bio-input").value = p.bio || "";
      $("bio-count").textContent = `${(p.bio || "").length} / 280`;
    } else {
      setFollowBtn(Boolean(p.is_following));
    }
    closeEdit();

    $("profile-posts").replaceChildren(...posts.map(buildMessageItem));
  } catch (_) {
    if (activePanel === "profile" && viewingId === wanted) { viewingId = null; showPanel("home"); }
  } finally {
    $("follow-btn").disabled = false;
  }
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
      `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="100%" height="100%" fill="#cdc4b3"/></svg>`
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
    setAvatars(result.pfp);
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
    openAuth("login");
  }
})();
