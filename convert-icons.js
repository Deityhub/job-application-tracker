/**
 * Convert SVG icons to PNG at multiple sizes for browser extension
 * Run with: node convert-icons.js
 */

import sharp from 'sharp';
import { readFileSync, existsSync } from 'fs';

const sizes = [16, 32, 48, 128];
const options = [
  'option-1-briefcase-chart',
  'option-2-calendar-check',
  'option-3-folder-docs',
  'option-4-target',
];

async function main() {
  console.log('SVG icon options created:');
  options.forEach(opt => {
    console.log(`  assets/icons/${opt}.svg`);
  });

  let anyConverted = false;
  for (const opt of options) {
    const svgPath = `assets/icons/${opt}.svg`;
    if (!existsSync(svgPath)) continue;

    const svg = readFileSync(svgPath, 'utf-8');

    for (const size of sizes) {
      const outPath = `assets/icons/${opt}-${size}.png`;
      await sharp(Buffer.from(svg))
        .resize(size, size)
        .png()
        .toFile(outPath);
      console.log(`  Created: ${outPath}`);
      anyConverted = true;
    }
  }

  if (anyConverted) {
    console.log('\nAll PNGs created successfully!');
    console.log('\nTo use an option as the extension icon:');
    console.log('  1. Copy the chosen option PNGs to icon16.png, icon32.png, etc.');
    console.log('  2. Or update public/manifest.json to point to the chosen option files');
  }
}

main().catch(console.error);
