/*
 * Bake the fixed world of Empire mode into public/empire/: world.json (the
 * provinces, borders and lettering) and a painted image of each of the three
 * sheets. Needs the dev server running (npx vite --port 5173).
 *
 *   node tools/build_empire_world.cjs [seed] [name]
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const seed = Number(process.argv[2] || 31);
const name = process.argv[3] || 'Hesperia';
const out = path.join(__dirname, '..', 'public', 'empire');

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.route('**/bake.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }));
  await page.goto('http://localhost:5173/bake.html');
  const res = await page.evaluate(async ([seed, name]) => {
    const m = await import('/src/dev/exportWorld.ts');
    return m.exportWorld(seed, name);
  }, [seed, name]);
  fs.writeFileSync(path.join(out, 'world.json'), res.json);
  res.images.forEach((d, i) => fs.writeFileSync(path.join(out, `plane${i}.webp`), Buffer.from(d.split(',')[1], 'base64')));
  const sizes = fs.readdirSync(out).map((f) => `${f} ${(fs.statSync(path.join(out, f)).size / 1024).toFixed(0)} KB`);
  console.log(`Baked ${name} (seed ${seed}):\n  ${sizes.join('\n  ')}`);
  await browser.close();
})();
