const $ = (id) => document.getElementById(id);

const views = {
  home: $("view-home"),
  auth: $("view-auth"),
  app: $("view-app"),
};

function showView(name) {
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

const panels = { messages: $("panel-messages"), profile: $("panel-profile") };
const navLinks = { messages: $("nav-messages"), profile: $("nav-profile") };

function showPanel(name) {
  Object.entries(panels).forEach(([key, el]) => el.classList.toggle("hidden", key !== name));
  Object.entries(navLinks).forEach(([key, el]) => el.classList.toggle("active", key === name));
  if (name === "profile") loadProfile();
  if (name === "messages") loadMessages();
}

$("nav-messages").onclick = (e) => { e.preventDefault(); showPanel("messages"); };
$("nav-profile").onclick = (e) => { e.preventDefault(); showPanel("profile"); };
$("nav-logout").onclick = async (e) => {
  e.preventDefault();
  await api("/auth/logout", { method: "POST" });
  showView("home");
};

async function enterApp() {
  showView("app");
  showPanel("messages");
}

/* ---------- Messages ---------- */

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

async function loadMessages() {
  const list = $("message-list");
  list.innerHTML = "";
  const messages = await api("/messages");
  for (const m of messages) {
    const li = document.createElement("li");
    const p = document.createElement("div");
    p.textContent = m.content; // textContent — never innerHTML — so message text can't inject markup
    const time = document.createElement("time");
    time.textContent = new Date(m.created_at + "Z").toLocaleString();
    li.appendChild(p);
    li.appendChild(time);
    list.appendChild(li);
  }
}

$("message-form").onsubmit = async (e) => {
  e.preventDefault();
  const input = $("message-input");
  const content = input.value.trim();
  if (!content) return;
  await api("/messages", { method: "POST", body: JSON.stringify({ content }) });
  input.value = "";
  loadMessages();
};

/* ---------- Profile ---------- */

async function loadProfile() {
  const me = await api("/me");
  $("profile-username").textContent = me.username;
  $("bio-input").value = me.bio || "";
  $("bio-count").textContent = `${(me.bio || "").length} / 280`;
  $("pfp-img").src = me.pfp || defaultAvatar();
}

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
    status.textContent = "Saved.";
    status.classList.remove("hidden");
  } catch (err) {
    status.textContent = err.message;
    status.classList.remove("hidden");
  }
  setTimeout(() => status.classList.add("hidden"), 2000);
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
    await api("/me");
    await enterApp();
  } catch (_) {
    showView("home");
  }
})();
