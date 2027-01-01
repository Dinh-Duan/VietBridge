import 'dotenv/config';
import http from 'http';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Server as SocketIOServer } from 'socket.io';

import { connectDB, disconnectDB } from './config/db.js';
import { getRsaKeys } from './config/keys.js';
import { frontendDist, frontendIndex, uploadsDir } from './config/paths.js';
import { runSeed } from './seed/seedData.js';
import { setSocketIO } from './services/realtimeService.js';
import { readAuthSession } from './middleware/auth.js';
import { sanitizeMiddleware, csrfOriginCheck, apiRateLimiter } from './middleware/security.js';

import authRoutes from './routes/auth.js';
import productRoutes from './routes/products.js';
import pricingRoutes from './routes/pricing.js';
import orderRoutes from './routes/orders.js';
import documentRoutes from './routes/documents.js';
import marketingRoutes from './routes/marketing.js';
import affiliateRoutes from './routes/affiliates.js';
import workshopRoutes from './routes/workshops.js';
import inquiryRoutes from './routes/inquiries.js';
import returnRoutes from './routes/returns.js';
import notificationRoutes from './routes/notifications.js';
import uploadRoutes from './routes/uploads.js';
import messageRoutes from './routes/messages.js';
import payoutRoutes from './routes/payouts.js';
import analyticsRoutes from './routes/analytics.js';
import seoRoutes, { serveSeoInjectedSpa } from './routes/seo.js';
import { startEmailScheduler, stopEmailScheduler } from './services/emailScheduler.js';
import { recoverPendingPostCheckoutOrders } from './services/checkoutRecoveryService.js';

const app = express();
const server = http.createServer(app);

const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';
const PORT = Number(process.env.PORT || 5000);

// Socket.IO Real-time Bridge (Storefront <-> Admin BI Dashboard & Security Monitor)
const io = new SocketIOServer(server, {
  cors: {
    origin: [CLIENT_URL, process.env.PUBLIC_BASE_URL || 'http://localhost:5000', 'http://localhost:5173', 'http://localhost:5000'],
    credentials: true
  }
});
setSocketIO(io);
io.engine.use(cookieParser());

io.use(async (socket, next) => {
  try {
    const session = await readAuthSession(socket.request.cookies?.vb_token);
    if (session?.user) {
      socket.data.userId = String(session.user._id);
      socket.data.role = session.user.role;
      socket.data.expiresAt = session.expiresAt;
      return next();
    }
  } catch {
    // An invalid JWT never joins any private socket room.
  }
  return next(new Error('Authenticated session required'));
});

io.on('connection', (socket) => {
  const rooms = [`user:${socket.data.userId}`];
  if (socket.data.role === 'admin') rooms.push('admin');
  socket.join(rooms);
  const expiration = setTimeout(() => socket.disconnect(true), Math.max(0, socket.data.expiresAt - Date.now()));
  socket.once('disconnect', () => clearTimeout(expiration));
  socket.emit('realtime:connected', { status: 'connected', id: socket.id, role: socket.data.role });
});

// Lightweight gzip compression for text/JSON/JS/CSS responses
const COMPRESSIBLE_CT = /^(text\/|application\/(json|javascript|xml|xhtml\+xml)|image\/svg\+xml)/i;
app.use((req, res, next) => {
  if (!/\bgzip\b/i.test(req.headers['accept-encoding'] || '') || req.headers.range || req.method === 'HEAD') {
    return next();
  }
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  let gzip = null;
  let decided = false;

  const initCompression = () => {
    if (decided) return;
    decided = true;
    const ct = String(res.getHeader('Content-Type') || '');
    const alreadyEncoded = res.getHeader('Content-Encoding');
    const okStatus = res.statusCode >= 200 && res.statusCode < 300 && res.statusCode !== 204;
    if (!okStatus || alreadyEncoded || !COMPRESSIBLE_CT.test(ct)) return;

    res.removeHeader('Content-Length');
    res.setHeader('Content-Encoding', 'gzip');
    res.vary('Accept-Encoding');
    gzip = zlib.createGzip({ level: 6 });
    gzip.on('data', (chunk) => {
      if (!origWrite(chunk)) {
        gzip.pause();
        res.once('drain', () => gzip && gzip.resume());
      }
    });
    gzip.on('drain', () => res.emit('drain'));
    gzip.on('end', () => origEnd());
    res.once('close', () => {
      if (gzip && !gzip.destroyed) gzip.destroy();
    });
  };

  res.write = (chunk, encoding, cb) => {
    initCompression();
    if (gzip) return gzip.write(chunk, encoding, cb);
    return origWrite(chunk, encoding, cb);
  };

  res.end = (chunk, encoding, cb) => {
    initCompression();
    if (gzip) {
      if (typeof chunk === 'function') {
        cb = chunk;
        chunk = undefined;
      } else if (typeof encoding === 'function') {
        cb = encoding;
        encoding = undefined;
      }
      if (chunk !== undefined) gzip.write(chunk, encoding);
      gzip.end(cb);
      return res;
    }
    return origEnd(chunk, encoding, cb);
  };

  next();
});

// Security Headers + CORS + Body & Cookie Parsers + Sanitization + CSRF Check
app.use(
  helmet({
    contentSecurityPolicy: false, // allow Google Fonts, Unsplash & VietQR images cleanly
    crossOriginEmbedderPolicy: false
  })
);
app.use(
  cors({
    origin: [CLIENT_URL, 'http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5000'],
    credentials: true
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use(sanitizeMiddleware);
app.use('/api', apiRateLimiter);
app.use('/api', csrfOriginCheck);

// SEO routes (/robots.txt, /sitemap.xml, /api/seo/inspect)
app.use('/', seoRoutes);

// Health Check
app.get('/api/health', (_req, res) => {
  const { fingerprint } = getRsaKeys();
  res.json({
    status: 'ok',
    service: 'VietBridge Export API',
    rsaPublicKeyFingerprint: fingerprint,
    timestamp: new Date().toISOString()
  });
});

// REST API Routes
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/pricing', pricingRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/marketing', marketingRoutes);
app.use('/api/affiliates', affiliateRoutes);
app.use('/api/workshops', workshopRoutes);
app.use('/api/inquiries', inquiryRoutes);
app.use('/api/returns', returnRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/payouts', payoutRoutes);
app.use('/api/analytics', analyticsRoutes);

// Serve user-uploaded review / return evidence images
fs.mkdirSync(uploadsDir, { recursive: true });
app.use('/uploads', express.static(uploadsDir, { maxAge: '7d' }));

// Serve built React SPA with Dynamic International SEO (hreflang, OG, JSON-LD) Injection
if (fs.existsSync(frontendIndex)) {
  app.use('/assets', express.static(path.join(frontendDist, 'assets'), { maxAge: '1y', immutable: true }));
  app.use('/images', express.static(path.join(frontendDist, 'images'), { maxAge: '7d' }));
  app.use(express.static(frontendDist, { index: false }));
  app.get('*', serveSeoInjectedSpa);
}

async function start() {
  try {
    getRsaKeys();
    await connectDB();
    await runSeed({ force: false });
    await recoverPendingPostCheckoutOrders().catch((err) => {
      console.error('[CheckoutRecovery] Startup sweep failed:', err.message);
    });
    startEmailScheduler(60_000);

    server.listen(PORT, () => {
      console.log(`\n=======================================================`);
      console.log(` VietBridge Export Server running on http://localhost:${PORT}`);
      console.log(` Health Check : http://localhost:${PORT}/api/health`);
      console.log(` Sitemap XML  : http://localhost:${PORT}/sitemap.xml`);
      console.log(`=======================================================\n`);
    });
  } catch (err) {
    console.error('[Startup Error]', err);
    process.exit(1);
  }
}

process.on('SIGINT', async () => {
  stopEmailScheduler();
  await disconnectDB();
  process.exit(0);
});

start();
