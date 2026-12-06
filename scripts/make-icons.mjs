// Draws the app icon (a paragraph with one line highlighted) and saves it in the sizes Android asks for.
// Run with: node scripts/make-icons.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const BOARD = '#20382e';
const CHALK = '#e9ebe2';
const HIGHLIGHT = '#f2d35f';

// Everything sits inside the central circle Android may crop a "maskable" icon to.
const icon = ({ rounded }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="${BOARD}"/>
  <rect x="144" y="164" width="224" height="30" rx="15" fill="${CHALK}"/>
  <rect x="124" y="226" width="264" height="60" rx="12" fill="${HIGHLIGHT}"/>
  <rect x="144" y="241" width="184" height="30" rx="15" fill="${BOARD}"/>
  <rect x="144" y="318" width="136" height="30" rx="15" fill="${CHALK}"/>
</svg>
`;

const png = (svg, size) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toBuffer();

await mkdir('public', { recursive: true });
await writeFile('app/icon.svg', icon({ rounded: true }));
await writeFile('public/icon-192.png', await png(icon({ rounded: true }), 192));
await writeFile('public/icon-512.png', await png(icon({ rounded: true }), 512));
await writeFile('public/icon-maskable-512.png', await png(icon({ rounded: false }), 512));
await writeFile('app/apple-icon.png', await png(icon({ rounded: false }), 180));
console.log('Icons written to app/ and public/');
