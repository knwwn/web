// Small shared helpers used by server.js and passed into views.

function timeAgo(isoLike) {
  const then = new Date(isoLike.endsWith('Z') ? isoLike : isoLike + 'Z').getTime();
  const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));

  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  const then_d = new Date(isoLike.endsWith('Z') ? isoLike : isoLike + 'Z');
  return then_d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// Deterministic hue per username so avatars have varied, stable colors
// instead of every user sharing one gradient.
function avatarHue(username) {
  let hash = 0;
  for (let i = 0; i < username.length; i++) {
    hash = (hash * 31 + username.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

module.exports = { timeAgo, avatarHue };
