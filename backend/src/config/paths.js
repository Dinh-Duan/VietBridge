import { fileURLToPath } from 'node:url';

const frontendBuild = new URL('../../../frontend/dist/', import.meta.url);
const uploadsUrl = new URL('../../uploads/', import.meta.url);

export const frontendDist = fileURLToPath(frontendBuild);
export const frontendIndex = fileURLToPath(new URL('index.html', frontendBuild));
export const uploadsDir = fileURLToPath(uploadsUrl);
