// Pre-renders the landing photos as AVIF and WebP at the widths the page can use, so the CDN serves
// them as plain immutable files instead of optimizing on demand (a cold request cost ~1.5s).
// Run after changing anything in public/landing:  npm run images
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "public", "landing");
const out = path.join(source, "v");
const manifest = path.join(root, "lib", "landing", "images.gen.ts");

// Device widths offered for full-bleed / zoomed photos (up to 4K UHD), capped at the master's own width below.
const FULL = [640, 750, 828, 1080, 1200, 1600, 1920, 2560, 3840];

/** name → { file, widths } plus optional proportional square crops that produce their own master. */
const SETS = {
  "00-hero-golden-hour": { file: "00-hero-golden-hour.jpg", widths: FULL },
  "01-porky-bad-night": { file: "01-porky-bad-night.jpg", widths: FULL },
  "02-coin-pool-cannonball": { file: "02-coin-pool-cannonball.jpg", widths: FULL },
  "03-django-portrait": { file: "03-django-portrait.jpg", widths: [400, 480, 600, 800, 1200, 1600] },
  "04-porky-portrait": { file: "04-porky-portrait.jpg", widths: [400, 480, 600, 800, 1200, 1600] },
  "07a-lore-django-wakes": { file: "07a-lore-django-wakes.jpg", widths: [256, 320, 384, 480, 640, 768, 1080, 1440] },
  "07b-lore-porky-wakes": { file: "07b-lore-porky-wakes.jpg", widths: [256, 320, 384, 480, 640, 768, 1080, 1600] },
  "08-lore-night-shift": { file: "08-lore-night-shift.jpg", widths: [512, 640, 750, 828, 1080, 1440, 1920, 2400] },
  "09-sendoff-convertible": { file: "09-sendoff-convertible.jpg", widths: FULL },
  "10-pool-daylight-original": { file: "10-pool-daylight-original.jpg", widths: FULL },
  // The speech-bubble faces: proportional square crops from each portrait, independent of master resolution (see ui.tsx).
  "face-django": { file: "face-django.jpg", from: "03-django-portrait.jpg", crop: { left: 454 / 1122, top: 11 / 1402, size: 281 / 1122 }, widths: [64, 96, 128, 160, 192, 256] },
  "face-porky": { file: "face-porky.jpg", from: "04-porky-portrait.jpg", crop: { left: 446 / 1122, top: 17 / 1402, size: 281 / 1122 }, widths: [64, 96, 128, 160, 192, 256] },
};

// Quality targets match what next/image produced for quality=75: WebP 75 and AVIF scaled by sharp's 50/80 ratio.
const WEBP = { quality: 75 };
const AVIF = { quality: 50, effort: 4 };
// The loading placeholder: a 16px, pre-blurred lossless WebP (~250 bytes). The browser stretches it into the same
// soft wash next/image's blur placeholder showed, without the SVG filter that wash cost to paint.
const PLACEHOLDER = { width: 16, blur: 1.8 };

export const hashOf = (buffer) => createHash("sha256").update(buffer).digest("hex").slice(0, 8);

async function main() {
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const entries = {};
  for (const [name, set] of Object.entries(SETS)) {
    if (set.crop) {
      const srcPath = path.join(source, set.from);
      const srcMeta = await sharp(srcPath).metadata();
      const size = Math.round(srcMeta.width * set.crop.size);
      const region = {
        left: Math.round(srcMeta.width * set.crop.left),
        top: Math.round(srcMeta.height * set.crop.top),
        width: size,
        height: size,
      };
      const master = await sharp(srcPath).extract(region).jpeg({ quality: 92, progressive: true, mozjpeg: true }).toBuffer();
      await writeFile(path.join(source, set.file), master);
    }
    const buffer = await readFile(path.join(source, set.file));
    const meta = await sharp(buffer).metadata();
    const hash = hashOf(buffer);
    const widths = [...new Set([...set.widths.filter((w) => w < meta.width), meta.width])].sort((a, b) => a - b);
    let bytes = 0;
    for (const width of widths) {
      const base = `${name}.${hash}-${width}`;
      const resized = sharp(buffer).resize(width, undefined, { withoutEnlargement: true });
      const [avif, webp] = await Promise.all([resized.clone().avif(AVIF).toBuffer(), resized.clone().webp(WEBP).toBuffer()]);
      await writeFile(path.join(out, `${base}.avif`), avif);
      await writeFile(path.join(out, `${base}.webp`), webp);
      bytes += avif.length + webp.length;
    }
    const tiny = await sharp(buffer).resize(PLACEHOLDER.width).blur(PLACEHOLDER.blur).webp({ lossless: true }).toBuffer();
    const placeholder = `data:image/webp;base64,${tiny.toString("base64")}`;
    entries[name] = { file: set.file, hash, width: meta.width, height: meta.height, widths, placeholder };
    console.log(`${name.padEnd(26)} ${meta.width}x${meta.height}  ${widths.join(",")}  ${(bytes / 1024).toFixed(0)} KB`);
  }
  const lines = Object.entries(entries).map(
    ([name, e]) => `  "${name}": { file: "${e.file}", hash: "${e.hash}", width: ${e.width}, height: ${e.height}, widths: [${e.widths.join(", ")}], placeholder: "${e.placeholder}" },`,
  );
  await writeFile(
    manifest,
    `// Generated by scripts/build-images.mjs — run \`npm run images\` after changing public/landing. Do not edit.
export const images = {
${lines.join("\n")}
} as const;

export type ImageName = keyof typeof images;
`,
  );
  const files = await readdir(out);
  console.log(`${files.length} files in public/landing/v, manifest at lib/landing/images.gen.ts`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
