import { fileURLToPath } from 'node:url';

const frontendBuild = new URL('../../../frontend/dist/', import.meta.url);

export const frontendDist = fileURLToPath(frontendBuild);
export const frontendIndex = fileURLToPath(new URL('index.html', frontendBuild));
