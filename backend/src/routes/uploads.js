import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { uploadsDir } from '../config/paths.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

const ALLOWED_MIME_TO_EXT = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp']
]);

function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: '.png' };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }
  return null;
}

const uploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'RATE_LIMITED', message: 'Too many image uploads. Please wait a few minutes and try again.' }
});

fs.mkdirSync(uploadsDir, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 3 * 1024 * 1024, // 3 MB per image
    files: 4
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TO_EXT.has(file.mimetype)) {
      return cb(new Error('Only JPG, PNG, and WebP images are supported.'));
    }
    return cb(null, true);
  }
});

router.post('/images', requireAuth, uploadRateLimiter, (req, res) => {
  upload.array('images', 4)(req, res, async (err) => {
    if (err) {
      return res.status(400).json({
        error: 'UPLOAD_FAILED',
        message: err.code === 'LIMIT_FILE_SIZE'
          ? 'Each image must be 3 MB or smaller.'
          : err.code === 'LIMIT_FILE_COUNT'
            ? 'You can upload up to 4 images at once.'
            : err.message
      });
    }

    const incoming = req.files || [];
    if (incoming.length === 0) {
      return res.status(400).json({ error: 'NO_FILES', message: 'Please attach at least one image.' });
    }

    // Verify magic bytes of EVERY file before writing any file to disk
    const verified = [];
    for (const f of incoming) {
      const detected = detectImageFormat(f.buffer);
      if (!detected) {
        return res.status(400).json({
          error: 'INVALID_IMAGE_CONTENT',
          message: 'One or more uploaded files are not valid JPG, PNG, or WebP images.'
        });
      }
      verified.push({ ...f, detected });
    }

    const writtenPaths = [];
    try {
      fs.mkdirSync(uploadsDir, { recursive: true });
      const files = [];
      for (const f of verified) {
        const token = crypto.randomBytes(8).toString('hex');
        const filename = `${Date.now()}-${token}${f.detected.ext}`;
        const dest = path.join(uploadsDir, filename);
        await fs.promises.writeFile(dest, f.buffer);
        writtenPaths.push(dest);
        files.push({
          url: `/uploads/${filename}`,
          filename,
          size: f.buffer.length,
          mimetype: f.detected.mime
        });
      }
      return res.status(201).json({ files });
    } catch (writeErr) {
      await Promise.allSettled(writtenPaths.map((p) => fs.promises.unlink(p)));
      return res.status(500).json({ error: 'UPLOAD_FAILED', message: 'Failed to save uploaded images.' });
    }
  });
});

export default router;
