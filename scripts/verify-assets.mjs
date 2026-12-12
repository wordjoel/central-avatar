/**
 * Valida os assets críticos contra `scripts/assets-manifest.json` (MD5).
 * Sai com código 1 se algum arquivo estiver ausente ou divergente —
 * uso: `npm run verify-assets` (local ou passo de build/CI).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(path.join(rootDir, 'scripts/assets-manifest.json'), 'utf8'));

let failures = 0;
for (const asset of manifest.assets) {
  const file = path.join(rootDir, asset.path);
  if (!existsSync(file)) {
    console.error(`AUSENTE  ${asset.path} (${asset.preset}/${asset.variant})`);
    failures += 1;
    continue;
  }
  const md5 = createHash('md5').update(readFileSync(file)).digest('hex');
  if (md5 !== asset.md5.toLowerCase()) {
    console.error(`DIVERGENTE ${asset.path} (${asset.preset}/${asset.variant}) esperado ${asset.md5} obtido ${md5}`);
    failures += 1;
  } else {
    console.log(`OK       ${asset.path} (${asset.preset}/${asset.variant})`);
  }
}

if (failures > 0) {
  console.error(`\nverify-assets: ${failures} problema(s).`);
  process.exit(1);
}
console.log(`\nverify-assets: ${manifest.assets.length} assets íntegros.`);
