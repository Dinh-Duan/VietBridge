import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { uploadsDir } from '../config/paths.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

const ALLOWED_MIME_TO_EXT = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp']
]);

fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(uploadsDir, { recursive: true });
    cb(null, uploadsDir);
  },
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME_TO_EXT.get(file.mimetype) || path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const token = crypto.randomBytes(6).toString('hex');
    cb(null, `${Date.now()}-${token}${ext}`);
  }
});

const upload = multer({
  storage,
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

router.post('/images', requireAuth, (req, res) => {
  upload.array('images', 4)(req, res, (err) => {
    if (err) {
      const status = err.code === 'LIMIT_FILE_SIZE' || err.code === 'LIMIT_FILE_COUNT' ? 400 : 400;
      return res.status(status).json({
        error: 'UPLOAD_FAILED',
        message: err.code === 'LIMIT_FILE_SIZE'
          ? 'Each image must be 3 MB or smaller.'
          : err.code === 'LIMIT_FILE_COUNT'
            ? 'You can upload up to 4 images at once.'
            : err.message
      });
    }

    const files = (req.files || []).map((f) => ({
      url: `/uploads/${f.filename}`,
      filename: f.filename,
      size: f.size,
      mimetype: f.mimetype
    }));

    if (files.length === 0) {
      return res.status(400).json({ error: 'NO_FILES', message: 'Please attach at least one image.' });
    }

    return res.status(201).json({ files });
  });
});

export default router;
