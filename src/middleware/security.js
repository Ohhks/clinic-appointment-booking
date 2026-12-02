/**
 * Shared validation helpers, HTTP security headers, and lightweight rate limiting.
 */

export function isValidDateStr(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return false;
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function todayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizePhone(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ');
}

export function isValidPhone(phone) {
  const digits = phone.replace(/\D/g, '');
  return /^[+\d][\d\s\-()]{6,19}$/.test(phone) && digits.length >= 7 && digits.length <= 15;
}

/**
 * Apply baseline HTTP security headers without external dependencies.
 */
export function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self';"
  );
  next();
}

/**
 * Simple sliding-window in-memory rate limiter keyed by client IP.
 */
export function createRateLimiter({ windowMs, maxRequests, message }) {
  const hits = new Map();

  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const recent = (hits.get(key) || []).filter((ts) => now - ts < windowMs);

    if (recent.length >= maxRequests) {
      return res.status(429).json({ error: message || 'Too many requests. Please try again later.' });
    }

    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 1000) {
      for (const [k, list] of hits.entries()) {
        if (list.every((ts) => now - ts >= windowMs)) hits.delete(k);
      }
    }
    next();
  };
}
