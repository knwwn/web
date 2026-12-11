const jwt = require("jsonwebtoken");

// Reads the httpOnly session cookie (never trusts a header the client could forge
// via JS, since the cookie itself isn't readable by JS either).
function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies.session;
  if (!token) {
    return res.status(401).json({ error: "Not logged in." });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    req.userId = payload.sub;
    req.username = payload.username;
    next();
  } catch (err) {
    res.clearCookie("session");
    return res.status(401).json({ error: "Session expired. Log in again." });
  }
}

module.exports = { requireAuth };
