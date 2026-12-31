import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp'
};

export function getCloudinaryConfig(env = process.env) {
  const cloudName = String(env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = String(env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = String(env.CLOUDINARY_API_SECRET || '').trim();
  const folderPrefix = String(env.CLOUDINARY_FOLDER_PREFIX || 'vietbridge/products')
    .trim()
    .replace(/^\/+|\/+$/g, '');

  return {
    configured: Boolean(cloudName && apiKey && apiSecret),
    cloudName,
    apiKey,
    apiSecret,
    folderPrefix
  };
}

export function buildSkuAssetTarget(sku, slot = 'main', folderPrefix = 'vietbridge/products') {
  const cleanSku = String(sku || '').trim().toUpperCase();
  const cleanSlot = String(slot || 'main')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-');
  const assetFolder = `${folderPrefix}/${cleanSku}`;
  return {
    assetFolder,
    publicId: `${assetFolder}/${cleanSlot}`,
    displayName: cleanSlot
  };
}

/**
 * Builds a Cloudinary delivery URL with f_auto,q_auto and explicit version component
 * so replacing an image at the same public_id immediately busts CDN/browser caches.
 */
export function buildVersionedDeliveryUrl({ cloudName, publicId, version, format = 'jpg' }) {
  const cleanPublicId = String(publicId).replace(/^\/+/, '');
  const ext = format ? `.${String(format).replace(/^\./, '')}` : '';
  return `https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto/v${version}/${cleanPublicId}${ext}`;
}

function signCloudinaryParams(params, apiSecret) {
  const canonical = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${canonical}${apiSecret}`).digest('hex');
}

export async function uploadCatalogImageToCloudinary({ filePath, sku, slot = 'main', config = getCloudinaryConfig() }) {
  if (!config.configured) {
    throw new Error('Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.');
  }
  const absPath = path.resolve(filePath);
  const ext = path.extname(absPath).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime) {
    throw new Error(`Unsupported image format for ${absPath}. Use .jpg, .jpeg, .png, or .webp.`);
  }

  const buffer = fs.readFileSync(absPath);
  const target = buildSkuAssetTarget(sku, slot, config.folderPrefix);
  const timestamp = Math.floor(Date.now() / 1000);

  const signedParams = {
    asset_folder: target.assetFolder,
    display_name: target.displayName,
    invalidate: 'true',
    overwrite: 'true',
    public_id: target.publicId,
    timestamp: String(timestamp),
    unique_filename: 'false'
  };
  const signature = signCloudinaryParams(signedParams, config.apiSecret);

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mime }), path.basename(absPath));
  for (const [k, v] of Object.entries(signedParams)) {
    form.append(k, v);
  }
  form.append('api_key', config.apiKey);
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`;
  const res = await fetch(endpoint, { method: 'POST', body: form });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `Cloudinary upload failed (${res.status})`);
  }

  const deliveryUrl = buildVersionedDeliveryUrl({
    cloudName: config.cloudName,
    publicId: data.public_id,
    version: data.version,
    format: data.format || ext.slice(1)
  });

  return {
    sku,
    slot,
    assetFolder: target.assetFolder,
    publicId: data.public_id,
    version: data.version,
    format: data.format,
    bytes: data.bytes,
    width: data.width,
    height: data.height,
    deliveryUrl
  };
}
