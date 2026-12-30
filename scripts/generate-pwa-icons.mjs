// Generates the PWA icons (192, 512, maskable, apple touch) from the OJT Pass mark.
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

const outDir = path.resolve('public/icons')
await mkdir(outDir, { recursive: true })

function iconSvg(size, glyphScale) {
    const s = glyphScale
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
      <stop stop-color="#8E2037"/><stop offset="0.5" stop-color="#5C1224"/><stop offset="1" stop-color="#221016"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.12" cy="0.08" r="0.75">
      <stop stop-color="#FFD9D0" stop-opacity="0.22"/><stop offset="1" stop-color="#FFD9D0" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="h" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
      <stop stop-color="#FFFFFF"/><stop offset="1" stop-color="#F6D9DF"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <rect width="512" height="512" fill="url(#glow)"/>
  <circle cx="256" cy="256" r="190" fill="none" stroke="#F1D59B" stroke-opacity="0.18" stroke-width="2"/>
  <circle cx="256" cy="256" r="226" fill="none" stroke="#F1D59B" stroke-opacity="0.1" stroke-width="2"/>
  <g transform="translate(256 256) scale(${s}) translate(-20 -20)">
    <path d="M11.5 16v-2.2a2.3 2.3 0 0 1 2.3-2.3H16" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none"/>
    <path d="M28.5 16v-2.2a2.3 2.3 0 0 0-2.3-2.3H24" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none"/>
    <path d="M11.5 24v2.2a2.3 2.3 0 0 0 2.3 2.3H16" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none"/>
    <path d="M28.5 24v2.2a2.3 2.3 0 0 1-2.3 2.3H24" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none"/>
    <rect x="15" y="15" width="10" height="10" rx="3.2" fill="url(#h)" transform="rotate(45 20 20)"/>
    <circle cx="20" cy="20" r="1.7" fill="#70172A"/>
    <path d="M23 27.5 27.5 32" stroke="url(#h)" stroke-width="2.4" stroke-linecap="round"/>
  </g>
</svg>`
}

const standard = iconSvg(512, 11.6)
await sharp(Buffer.from(standard)).png().toFile(path.join(outDir, 'icon-512.png'))
await sharp(Buffer.from(standard)).resize(192, 192).png().toFile(path.join(outDir, 'icon-192.png'))
await sharp(Buffer.from(standard)).resize(32, 32).png().toFile(path.join(outDir, 'icon-32.png'))
await sharp(Buffer.from(standard)).resize(180, 180).png().toFile(path.join(outDir, 'apple-touch-icon.png'))
// Maskable: glyph smaller so it stays inside the safe zone
await sharp(Buffer.from(iconSvg(512, 9.6))).png().toFile(path.join(outDir, 'maskable-512.png'))
console.log('PWA icons written to public/icons')
