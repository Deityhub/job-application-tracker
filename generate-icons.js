import sharp from 'sharp';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const iconsDir = path.join(__dirname, 'assets', 'icons');

const targets = [
  { size: 16, source: 'icon16.svg', out: 'icon16.png' },
  { size: 32, source: 'icon.svg', out: 'icon32.png' },
  { size: 48, source: 'icon.svg', out: 'icon48.png' },
  { size: 96, source: 'icon.svg', out: 'icon96.png' },
  { size: 128, source: 'icon.svg', out: 'icon128.png' },
];

for (const { size, source, out } of targets) {
  await sharp(path.join(iconsDir, source), { density: 300 })
    .resize(size, size)
    .png()
    .toFile(path.join(iconsDir, out));
  console.log(`Generated ${out} (${size}x${size})`);
}