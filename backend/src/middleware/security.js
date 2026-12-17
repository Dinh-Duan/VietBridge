import rateLimit from 'express-rate-limit';

/**
 * Recursive NoSQL Injection & basic XSS payload sanitizer
 * Strips keys starting with '$' or containing '.' from objects
 */
function sanitizeObject(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeObject);

  const cleaned = {};
  for (const [key, value] of Object.entries(obj)) {
    if (key.startsWith('$') || key.includes('.')) {
      continue;
    }
    if (typeof value === 'string') {
      cleaned[key] = value
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/javascript:/gi, '');
    } else if (typeof value === 'object' && value !== null) {
      cleaned[key] = sanitizeObject(value);
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

export function sanitizeMiddleware(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeObject(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeObject(req.params);
  }
  next();
}

/**
 * CSRF Protection via Origin / Referer validation for state-changing requests
 */
export function csrfOriginCheck(req, res, next) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) return next();

  const origin = req.headers.origin;
  const allowedOrigins = [
    process.env.CLIENT_URL || 'http://localhost:5173',
    process.env.PUBLIC_BASE_URL || 'http://localhost:5000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5000'
  ];

  // Allow server-to-server / Postman / curl with no Origin header in dev, block foreign browser origins
  if (origin && !allowedOrigins.includes(origin)) {
    return res.status(403).json({
      error: 'CSRF_ORIGIN_BLOCKED',
      message: `Cross-site request blocked from unauthorized origin: ${origin}`
    });
  }
  return next();
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'RATE_LIMITED',
    message: 'Too many authentication requests. Please wait a few minutes.'
  }
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false
});
