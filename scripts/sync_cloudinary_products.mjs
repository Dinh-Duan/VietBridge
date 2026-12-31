/**
 * Cloudinary Catalog Image Sync Tool (Dry-run by default)
 *
 * Usage:
 *   # Dry-run audit of current manifest + optional local SKU folder (default: assets/catalog-images)
 *   node scripts/sync_cloudinary_products.mjs
 *
 *   # Dry-run migrating current verified local /images/products/* files to per-SKU Cloudinary folders
 *   node scripts/sync_cloudinary_products.mjs --migrate-current
 *
 *   # Dry-run using a custom local folder structured as <dir>/<SKU>/main.{jpg,png,webp} and detail-*.{jpg,png,webp}
 *   node scripts/sync_cloudinary_products.mjs --dir ./my-sku-photos
 *
 *   # Apply uploads to Cloudinary & write versioned URLs to backend/src/seed/productImagesBySku.json
 *   node scripts/sync_cloudinary_products.mjs --dir ./my-sku-photos --apply
 *
 *   # Also update Product.images in MongoDB for approved SKUs (NEVER modifies Product.isActive!)
 *   node scripts/sync_cloudinary_products.mjs --dir ./my-sku-photos --apply --update-db
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  CATALOG_PRODUCTS,
  IMAGES_MANIFEST_PATH,
  loadProductImagesBySku,
  loadProductCatalogStatus
} from '../backend/src/seed/productCatalog.js';
import {
  getCloudinaryConfig,
  buildSkuAssetTarget,
  uploadCatalogImageToCloudinary
} from '../backend/src/services/cloudinaryCatalogService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const frontendPublicDir = path.join(repoRoot, 'frontend', 'public');

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key && process.env[key] === undefined) process.env[key] = val;
  }
}

// Load backend/.env when run from repo root
loadEnvFile(path.join(repoRoot, 'backend', '.env'));

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function parseArgs(argv) {
  const args = { apply: false, updateDb: false, migrateCurrent: false, dir: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--apply') args.apply = true;
    else if (token === '--update-db') args.updateDb = true;
    else if (token === '--migrate-current') args.migrateCurrent = true;
    else if (token === '--dir' && argv[i + 1]) {
      args.dir = argv[i + 1];
      i += 1;
    } else if (token.startsWith('--dir=')) {
      args.dir = token.slice('--dir='.length);
    }
  }
  return args;
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function resolveLocalPublicFile(urlPath) {
  if (typeof urlPath !== 'string' || !urlPath.startsWith('/images/')) return null;
  const full = path.join(frontendPublicDir, urlPath.replace(/^\/+/, ''));
  return fs.existsSync(full) ? full : null;
}

function scanLocalSkuDirectory(baseDir) {
  const discovered = new Map();
  const unknownFolders = [];
  const validSkuSet = new Set(CATALOG_PRODUCTS.map((p) => p.sku));

  if (!baseDir || !fs.existsSync(baseDir)) {
    return { discovered, unknownFolders };
  }

  for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const sku = entry.name.trim().toUpperCase();
    if (!validSkuSet.has(sku)) {
      unknownFolders.push(entry.name);
      continue;
    }

    const skuDir = path.join(baseDir, entry.name);
    const files = fs
      .readdirSync(skuDir, { withFileTypes: true })
      .filter((f) => f.isFile() && IMAGE_EXTS.has(path.extname(f.name).toLowerCase()))
      .map((f) => f.name)
      .sort((a, b) => a.localeCompare(b));

    const mainFile = files.find((name) => path.basename(name, path.extname(name)).toLowerCase() === 'main');
    const detailFiles = files.filter((name) => name !== mainFile);

    if (mainFile || detailFiles.length > 0) {
      discovered.set(sku, {
        mainPath: mainFile ? path.join(skuDir, mainFile) : null,
        detailPaths: detailFiles.map((f) => ({
          slot: path.basename(f, path.extname(f)).toLowerCase(),
          filePath: path.join(skuDir, f)
        }))
      });
    }
  }

  return { discovered, unknownFolders };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cloudinaryConfig = getCloudinaryConfig();
  const imagesMap = loadProductImagesBySku();
  const statusMap = loadProductCatalogStatus();
  const skuByCode = new Map(CATALOG_PRODUCTS.map((p) => [p.sku, p]));

  const localDir = args.dir
    ? path.resolve(args.dir)
    : path.join(repoRoot, 'assets', 'catalog-images');

  const { discovered, unknownFolders } = scanLocalSkuDirectory(localDir);

  console.log('=== VietBridge Export · Cloudinary Catalog Sync ===');
  console.log(`Mode            : ${args.apply ? 'APPLY (will upload & write manifest)' : 'DRY-RUN (preview only — no writes)'}`);
  console.log(`Cloudinary      : ${cloudinaryConfig.configured ? `${cloudinaryConfig.cloudName} (prefix: ${cloudinaryConfig.folderPrefix})` : 'NOT CONFIGURED'}`);
  console.log(`Local SKU dir   : ${fs.existsSync(localDir) ? localDir : `${localDir} (not found)`}`);
  console.log(`Migrate current : ${args.migrateCurrent ? 'YES' : 'NO'}`);
  console.log(`Update MongoDB  : ${args.updateDb ? 'YES (Product.images only; never touches isActive)' : 'NO'}`);
  console.log('');

  // 1. Validate manifest keys
  const unknownManifestSkus = Object.keys(imagesMap).filter((sku) => !skuByCode.has(sku));
  const missingManifestSkus = CATALOG_PRODUCTS.map((p) => p.sku).filter((sku) => !(sku in imagesMap));

  // 2. Plan uploads per SKU
  const uploadPlan = [];
  const activeMissingMain = [];
  const hiddenMissingMain = [];
  const brokenLocalRefs = [];
  const urlOwners = new Map();
  const hashOwners = new Map();

  for (const item of CATALOG_PRODUCTS) {
    const sku = item.sku;
    const isActive = Boolean(statusMap?.[sku]?.isActive);
    const current = imagesMap[sku] || { main: null, gallery: [] };
    const localSku = discovered.get(sku);

    const plannedUploadsForSku = [];
    let effectiveMain = current.main || null;

    if (localSku?.mainPath) {
      const hash = sha256File(localSku.mainPath);
      const list = hashOwners.get(hash) || [];
      list.push(`${sku}:main (${localSku.mainPath})`);
      hashOwners.set(hash, list);

      const target = buildSkuAssetTarget(sku, 'main', cloudinaryConfig.folderPrefix);
      plannedUploadsForSku.push({ slot: 'main', filePath: localSku.mainPath, target, sha256: hash });
      effectiveMain = `[cloudinary:${target.publicId}]`;
    } else if (args.migrateCurrent && current.main?.startsWith('/images/')) {
      const localFile = resolveLocalPublicFile(current.main);
      if (!localFile) {
        brokenLocalRefs.push(`${sku}: ${current.main}`);
      } else {
        const hash = sha256File(localFile);
        const list = hashOwners.get(hash) || [];
        list.push(`${sku}:main (${current.main})`);
        hashOwners.set(hash, list);

        const target = buildSkuAssetTarget(sku, 'main', cloudinaryConfig.folderPrefix);
        plannedUploadsForSku.push({ slot: 'main', filePath: localFile, target, sha256: hash });
        effectiveMain = `[cloudinary:${target.publicId}]`;
      }
    } else if (current.main) {
      if (current.main.startsWith('/images/')) {
        const localFile = resolveLocalPublicFile(current.main);
        if (!localFile) {
          brokenLocalRefs.push(`${sku}: ${current.main}`);
        } else {
          const hash = sha256File(localFile);
          const list = hashOwners.get(hash) || [];
          list.push(`${sku}:main (${current.main})`);
          hashOwners.set(hash, list);
        }
      }
      const owners = urlOwners.get(current.main) || [];
      owners.push(sku);
      urlOwners.set(current.main, owners);
    }

    if (localSku?.detailPaths?.length) {
      for (const d of localSku.detailPaths) {
        const hash = sha256File(d.filePath);
        const target = buildSkuAssetTarget(sku, d.slot, cloudinaryConfig.folderPrefix);
        plannedUploadsForSku.push({ slot: d.slot, filePath: d.filePath, target, sha256: hash });
      }
    } else if (args.migrateCurrent && Array.isArray(current.gallery)) {
      current.gallery.forEach((gUrl, idx) => {
        if (!gUrl?.startsWith('/images/')) return;
        const localFile = resolveLocalPublicFile(gUrl);
        if (!localFile) {
          brokenLocalRefs.push(`${sku}:gallery[${idx}] ${gUrl}`);
          return;
        }
        const hash = sha256File(localFile);
        const slot = `detail-${idx + 1}`;
        const target = buildSkuAssetTarget(sku, slot, cloudinaryConfig.folderPrefix);
        plannedUploadsForSku.push({ slot, filePath: localFile, target, sha256: hash });
      });
    }

    if (!effectiveMain) {
      if (isActive) activeMissingMain.push(`${sku} (${item.nameVi})`);
      else hiddenMissingMain.push(sku);
    }

    if (plannedUploadsForSku.length > 0) {
      uploadPlan.push({ sku, nameVi: item.nameVi, isActive, uploads: plannedUploadsForSku });
    }
  }

  const duplicateUrls = [...urlOwners.entries()].filter(([, skus]) => skus.length > 1);
  const duplicateHashes = [...hashOwners.entries()].filter(([, entries]) => entries.length > 1);

  // 3. Print Audit Report
  const activeCount = CATALOG_PRODUCTS.filter((p) => statusMap?.[p.sku]?.isActive).length;
  console.log(`Catalog SKUs        : ${CATALOG_PRODUCTS.length} total (${activeCount} active, ${CATALOG_PRODUCTS.length - activeCount} hidden)`);
  console.log(`Active missing main : ${activeMissingMain.length}`);
  console.log(`Hidden missing main : ${hiddenMissingMain.length}`);
  console.log(`Duplicate main URLs : ${duplicateUrls.length}`);
  console.log(`Duplicate file hash : ${duplicateHashes.length}`);
  console.log(`Broken local paths  : ${brokenLocalRefs.length}`);
  console.log(`Unknown SKU folders : ${unknownFolders.length}`);
  console.log(`Planned SKU updates : ${uploadPlan.length}`);
  console.log('');

  if (unknownManifestSkus.length) console.log('[WARN] Unknown SKUs in productImagesBySku.json:', unknownManifestSkus.join(', '));
  if (missingManifestSkus.length) console.log('[WARN] Missing SKUs in productImagesBySku.json:', missingManifestSkus.join(', '));
  if (unknownFolders.length) console.log('[WARN] Unknown SKU folders ignored:', unknownFolders.join(', '));
  if (activeMissingMain.length) console.log('[ERROR] Active SKUs missing main image:\n  - ' + activeMissingMain.join('\n  - '));
  if (duplicateUrls.length) {
    console.log('[ERROR] Duplicate main image URLs across SKUs:');
    for (const [url, skus] of duplicateUrls) console.log(`  - ${url} -> ${skus.join(', ')}`);
  }
  if (duplicateHashes.length) {
    console.log('[ERROR] Identical image file reused across multiple SKUs:');
    for (const [hash, entries] of duplicateHashes) console.log(`  - sha256:${hash.slice(0, 12)} -> ${entries.join(', ')}`);
  }
  if (brokenLocalRefs.length) {
    console.log('[ERROR] Missing local image files referenced in manifest:\n  - ' + brokenLocalRefs.join('\n  - '));
  }

  if (uploadPlan.length > 0) {
    console.log('Planned uploads:');
    for (const entry of uploadPlan) {
      console.log(`  ${entry.sku} [${entry.isActive ? 'ACTIVE' : 'HIDDEN'}] — ${entry.nameVi}`);
      for (const u of entry.uploads) {
        console.log(`    -> ${u.slot}: ${path.relative(repoRoot, u.filePath)} => ${u.target.publicId}`);
      }
    }
  } else {
    console.log('No local uploads queued. Add SKU folders under assets/catalog-images/<SKU>/main.jpg or pass --migrate-current.');
  }

  const hasBlockingErrors =
    activeMissingMain.length > 0 ||
    duplicateUrls.length > 0 ||
    duplicateHashes.length > 0 ||
    brokenLocalRefs.length > 0;

  if (!args.apply) {
    console.log('\nDry-run complete. No files or database records were modified.');
    if (hasBlockingErrors) process.exit(1);
    return;
  }

  if (hasBlockingErrors) {
    console.error('\nAborted --apply due to blocking validation errors above.');
    process.exit(1);
  }

  if (uploadPlan.length > 0 && !cloudinaryConfig.configured) {
    console.error('\nAborted --apply: Cloudinary credentials missing in backend/.env (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).');
    process.exit(1);
  }

  // 4. Execute uploads and update ONLY productImagesBySku.json (never touches productCatalogStatus.json)
  const nextImagesMap = structuredClone(imagesMap);
  const updatedSkus = [];

  for (const entry of uploadPlan) {
    const skuEntry = nextImagesMap[entry.sku] || { main: null, gallery: [] };
    const nextGallery = [];
    const cloudinaryMeta = { ...(skuEntry.cloudinary || {}) };

    for (const u of entry.uploads) {
      const uploaded = await uploadCatalogImageToCloudinary({
        filePath: u.filePath,
        sku: entry.sku,
        slot: u.slot,
        config: cloudinaryConfig
      });
      console.log(`  [UPLOADED] ${entry.sku}/${u.slot} -> ${uploaded.deliveryUrl}`);
      if (u.slot === 'main') {
        skuEntry.main = uploaded.deliveryUrl;
        cloudinaryMeta.main = { publicId: uploaded.publicId, version: uploaded.version };
      } else {
        nextGallery.push(uploaded.deliveryUrl);
        cloudinaryMeta[u.slot] = { publicId: uploaded.publicId, version: uploaded.version };
      }
    }

    if (nextGallery.length > 0) {
      skuEntry.gallery = nextGallery;
    }
    skuEntry.cloudinary = cloudinaryMeta;
    nextImagesMap[entry.sku] = skuEntry;
    updatedSkus.push(entry.sku);
  }

  if (updatedSkus.length > 0) {
    fs.writeFileSync(IMAGES_MANIFEST_PATH, `${JSON.stringify(nextImagesMap, null, 2)}\n`, 'utf8');
    console.log(`\nUpdated ${path.relative(repoRoot, IMAGES_MANIFEST_PATH)} for ${updatedSkus.length} SKU(s).`);
  }

  // 5. Optional MongoDB sync (updates Product.images ONLY — never changes Product.isActive)
  if (args.updateDb) {
    const { connectDB, disconnectDB } = await import('../backend/src/config/db.js');
    const { default: Product } = await import('../backend/src/models/Product.js');
    const { getImagesArrayForSku } = await import('../backend/src/seed/productCatalog.js');
    await connectDB();
    try {
      let modified = 0;
      for (const item of CATALOG_PRODUCTS) {
        const imgs = getImagesArrayForSku(nextImagesMap, item.sku);
        if (imgs.length === 0) continue;
        const res = await Product.updateOne({ sku: item.sku }, { $set: { images: imgs } });
        if (res.modifiedCount > 0) modified += 1;
      }
      console.log(`MongoDB synced: updated images on ${modified} product(s) (isActive untouched).`);
    } finally {
      await disconnectDB();
    }
  }
}

main().catch((err) => {
  console.error('[Sync Error]', err.message);
  process.exit(1);
});
