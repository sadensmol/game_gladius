import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function contactSheetArguments(args) {
  assert(args[0], 'an output directory is required');
  const directory = path.resolve(args[0]);
  const sources = args.length > 1 ? args.slice(1).map(source => path.resolve(source)) : [directory];
  return { directory, sources };
}

export async function writeContactSheets({ directory, sources = [directory], browser, log = console.log }) {
 try {
  await mkdir(directory, { recursive: true });
  const page = await browser.newPage();
  for (const [width, height] of [[320, 568], [568, 320], [390, 844], [844, 390], [768, 1024], [1024, 768], [1440, 900]]) {
    const images = [];
    for (const phase of ['hall', 'question', 'wrong', 'correct', 'drill']) {
      for (const language of ['ka', 'ru', 'uk', 'en']) {
        const name = `${language}-${width}x${height}-${phase}.png`;
        let bytes;
        for (const source of sources) {
          try { bytes = await readFile(path.join(source, name)); break; }
          catch (error) { if (error.code !== 'ENOENT') throw error; }
        }
        assert(bytes, `the original native capture ${name} must exist`);
        images.push(`<img alt="${name}" src="data:image/png;base64,${bytes.toString('base64')}">`);
      }
    }
    await page.setViewportSize({ width: width * 4, height: height * 5 });
    await page.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(4,${width}px)}img{width:${width}px;height:${height}px}</style>${images.join('')}`);
    await page.evaluate(() => Promise.all([...document.images].map(image => image.decode())));
    await page.screenshot({ path: path.join(directory, `contact-${width}x${height}.png`), fullPage: true });
    log(`contact-${width}x${height}.png: 20 original native captures`);
  }
 } finally { await browser.close(); }
}

async function main(args) {
  const options = contactSheetArguments(args);
  const require = createRequire(import.meta.url);
  const { chromium } = require('/home/agent/.npm/_npx/9833c18b2d85bc59/node_modules/playwright');
  const base = fileURLToPath(new URL('../../../../../', import.meta.url));
  const browser = await chromium.launch({ headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-webgl'],
    env: { ...process.env, LD_LIBRARY_PATH: path.join(base, '.scratch/school-loop/sysroot/usr/lib/aarch64-linux-gnu'), FONTCONFIG_FILE: path.join(base, '.scratch/school-loop/fonts.conf') } });
  await writeContactSheets({ ...options, browser });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
