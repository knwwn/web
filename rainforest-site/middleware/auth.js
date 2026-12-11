function requireLogin(req, res, next) {
  if (!req.session.userId) {
    req.session.flashError = 'Please log in to view that page.';
    return res.redirect('/login');
  }
  next();
}

module.exports = { requireLogin };
