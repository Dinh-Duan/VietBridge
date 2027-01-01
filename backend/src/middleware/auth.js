import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';
import User from '../models/User.js';
import RefreshToken from '../models/RefreshToken.js';
import { recordAudit } from '../services/auditService.js';

const REFRESH_COOKIE_NAME = 'vb_refresh';
const REFRESH_TTL_MS = 30 * 24 * 3600 * 1000;

function hashRefreshToken(rawToken) {
  return createHash('sha256').update(String(rawToken)).digest('hex');
}

const exampleSecret = 'vietbridge_export_jwt_secret_2026_change_in_prod';
const processSecret = randomBytes(32);
const JWT_SECRET = () => {
  const secret = process.env.JWT_SECRET?.trim();
  return secret && secret !== exampleSecret ? secret : processSecret;
};

export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role
    },
    JWT_SECRET(),
    { algorithm: 'HS256', expiresIn: '7d' }
  );
}

export function setAuthCookie(res, token) {
  res.cookie('vb_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 3600 * 1000,
    path: '/'
  });
}

export function clearAuthCookie(res) {
  res.clearCookie('vb_token', { path: '/' });
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/' });
}

export async function issueRefreshToken(user, req, res) {
  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = hashRefreshToken(rawToken);
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS);

  await RefreshToken.create({
    tokenHash,
    userId: user._id,
    expiresAt,
    ip: req.ip || '',
    userAgent: String(req.headers['user-agent'] || '').slice(0, 200)
  });

  res.cookie(REFRESH_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: REFRESH_TTL_MS,
    path: '/'
  });
  return rawToken;
}

export async function rotateRefreshToken(req, res) {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = hashRefreshToken(rawToken);
  const existing = await RefreshToken.findOne({
    tokenHash,
    revokedAt: null,
    expiresAt: { $gt: new Date() }
  });
  if (!existing) return null;

  const user = await User.findById(existing.userId).select('-passwordHash');
  if (!user || !user.isActive || (user.approvalStatus && user.approvalStatus !== 'approved')) {
    existing.revokedAt = new Date();
    await existing.save();
    return null;
  }

  existing.revokedAt = new Date();
  await existing.save();

  const accessToken = signAuthToken(user);
  setAuthCookie(res, accessToken);
  await issueRefreshToken(user, req, res);
  return user;
}

export async function revokeRefreshTokenFromRequest(req) {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!rawToken) return;
  await RefreshToken.updateOne(
    { tokenHash: hashRefreshToken(rawToken), revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

export async function revokeAllUserRefreshTokens(userId) {
  await RefreshToken.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

function extractToken(req) {
  if (req.cookies?.vb_token) return req.cookies.vb_token;
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7);
  return null;
}

export async function readAuthSession(token) {
  if (!token) return null;
  const decoded = jwt.verify(token, JWT_SECRET(), { algorithms: ['HS256'] });
  const user = await User.findById(decoded.sub).select('-passwordHash');
  if (!user?.isActive || user.role !== decoded.role || (user.approvalStatus && user.approvalStatus !== 'approved')) return null;
  return { user, expiresAt: decoded.exp * 1000 };
}

export async function optionalAuth(req, _res, next) {
  try {
    const session = await readAuthSession(extractToken(req));
    if (session) req.user = session.user;
  } catch {
    // ignore invalid optional token
  }
  return next();
}

export async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Authentication required' });
    }
    const session = await readAuthSession(token);
    if (!session) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Sign in again to continue' });
    }
    req.user = session.user;
    return next();
  } catch {
    return res.status(401).json({ error: 'INVALID_TOKEN', message: 'Session expired or invalid token' });
  }
}

export function requireRoles(...allowedRoles) {
  return async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      await recordAudit({
        action: 'RBAC_DENIED',
        severity: 'warn',
        actor: req.user,
        ip: req.ip,
        country: req.user.country || 'VN',
        resource: `${req.method} ${req.originalUrl}`,
        details: { requiredRoles: allowedRoles, actualRole: req.user.role }
      });
      return res.status(403).json({
        error: 'FORBIDDEN_ROLE',
        message: `Access denied. Required role: ${allowedRoles.join(' or ')}`
      });
    }
    return next();
  };
}
