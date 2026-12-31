
// v2.4 weapon shop / BEM tests (Playwright + headless Chrome).
// Run: node tests/weapons.mjs   (needs playwright-core; set PW_CORE / CHROME to override paths)
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
for (const m of [process.env.PW_CORE, 'playwright-core', 'playwright', '/tmp/pw-test/node_modules/playwright-core'].filter(Boolean)) {
  try { ({ chromium } = require(m)); break; } catch {}
}
if (!chromium) { console.error('playwright-core not found (set PW_CORE)'); process.exit(2); }
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const root = new URL('../blade/', import.meta.url).pathname;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const name = u.pathname.replace(/^\/blade\//, '');
  if (name === '' || name === 'index.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(fs.readFileSync(path.join(root, 'index.html'))); }
  const f = path.join(root, path.basename(name));
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port + '/blade/';
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const KEY = 'blade_circuit_prog_v2';
let passed = 0, failed = 0;
const errors = [];

async function open(query = '', storage = null) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (storage) await ctx.addInitScript(([k, v]) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem(k, v); localStorage.setItem('__seeded', '1'); } }, [KEY, JSON.stringify(storage)]);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(base + query);
  await p.waitForTimeout(400);
  return { ctx, p };
}
async function fight(p, winner = 1) {
  await p.keyboard.press('Enter');
  await p.waitForTimeout(3200);
  await p.evaluate((w) => window.BLADE_TEST.forceOver(w), winner);
  await p.waitForTimeout(400);
}
const shop = (p) => p.evaluate(() => window.BLADE_TEST.shop());
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✅ ' + name); }
  catch (e) { failed++; console.error('  ❌ ' + name + ': ' + (e.stack || e.message)); }
}

await test('new player starts with 0 BEM and a versioned shop', async () => {
  const { ctx, p } = await open();
  const s = await shop(p);
  assert.equal(s.v, 1); assert.equal(s.bem, 0); assert.deepEqual(s.owned, []);
  assert.equal(await p.evaluate(() => window.BLADE_TEST.weapons().length), 14);
  await ctx.close();
});

await test('a finished fight earns BEM (win pays more than a loss) and shows +N BEM', async () => {
  const a = await open();
  await fight(a.p, 1);
  const win = (await shop(a.p)).bem;
  const shown = await a.p.evaluate(() => { const e = document.querySelector('.viral-panel .vp-bem'); return e && e.textContent; });
  assert.ok(win > 0, 'win earned ' + win);
  assert.ok(shown && shown.includes('+' + win), 'result panel shows ' + shown);
  await a.ctx.close();
  const b = await open();
  await fight(b.p, 2);
  const loss = (await shop(b.p)).bem;
  assert.ok(loss > 0 && loss < win, 'loss ' + loss + ' < win ' + win);
  await b.ctx.close();
});

await test('buying deducts the price, adds to inventory with NEW, auto-equips the first weapon', async () => {
  const { ctx, p } = await open();
  await p.evaluate(() => window.BLADE_TEST.giveBem(500));
  const r = await p.evaluate(() => window.BLADE_TEST.buy('circuit_dagger'));
  assert.equal(r.ok, true);
  const s = await shop(p);
  assert.equal(s.bem, 380); assert.deepEqual(s.owned, ['circuit_dagger']); assert.equal(s.equip, 'circuit_dagger');
  assert.deepEqual(s.fresh, ['circuit_dagger']);
  const again = await p.evaluate(() => window.BLADE_TEST.buy('circuit_dagger'));
  assert.equal(again.ok, false); assert.equal(again.why, 'owned');
  await ctx.close();
});

await test('insufficient funds and unknown ids are rejected without changes', async () => {
  const { ctx, p } = await open();
  await p.evaluate(() => window.BLADE_TEST.giveBem(50));
  const r = await p.evaluate(() => window.BLADE_TEST.buy('circuit_dagger'));
  assert.equal(r.ok, false); assert.equal(r.why, 'funds');
  const u = await p.evaluate(() => window.BLADE_TEST.buy('nope'));
  assert.equal(u.why, 'unknown');
  const s = await shop(p);
  assert.equal(s.bem, 50); assert.deepEqual(s.owned, []);
  await ctx.close();
});

await test('level and fighter-mastery unlock requirements are enforced', async () => {
  const { ctx, p } = await open(undefined, { xp: 0, wins: 0, losses: 0 });
  await p.evaluate(() => window.BLADE_TEST.giveBem(5000));
  let r = await p.evaluate(() => window.BLADE_TEST.buy('circuit_katana'));
  assert.equal(r.why, 'locked');
  r = await p.evaluate(() => window.BLADE_TEST.buy('dragon_blade'));
  assert.equal(r.why, 'locked');
  await ctx.close();
  const b = await open('', { xp: 4000, wins: 20, mastery: { steel: 1 } });
  await b.p.evaluate(() => window.BLADE_TEST.giveBem(5000));
  r = await b.p.evaluate(() => window.BLADE_TEST.buy('circuit_katana'));
  assert.equal(r.ok, true);
  r = await b.p.evaluate(() => window.BLADE_TEST.buy('dragon_blade'));
  assert.equal(r.ok, true);
  await b.ctx.close();
});

await test('equip / unequip, only owned weapons can be equipped, NEW clears on equip', async () => {
  const { ctx, p } = await open('', { xp: 4000 });
  await p.evaluate(() => window.BLADE_TEST.giveBem(5000));
  await p.evaluate(() => window.BLADE_TEST.buy('circuit_dagger'));
  await p.evaluate(() => window.BLADE_TEST.buy('pixel_knuckles'));
  assert.equal((await shop(p)).equip, 'circuit_dagger');
  assert.equal(await p.evaluate(() => window.BLADE_TEST.equip('pixel_knuckles')), true);
  let s = await shop(p);
  assert.equal(s.equip, 'pixel_knuckles'); assert.ok(!s.fresh.includes('pixel_knuckles'));
  assert.equal(await p.evaluate(() => window.BLADE_TEST.equip('crown_saber')), false);
  await p.evaluate(() => window.BLADE_TEST.equip(''));
  assert.equal((await shop(p)).equip, '');
  await ctx.close();
});

await test('shop UI: buy through the buttons, inventory shows the weapon', async () => {
  const { ctx, p } = await open();
  await p.evaluate(() => window.BLADE_TEST.giveBem(300));
  await p.click('#bArmory');
  await p.click('[data-w="pixel_knuckles"]');
  await p.click('[data-ask="pixel_knuckles"]');
  await p.click('[data-buy="pixel_knuckles"]');
  await p.waitForTimeout(200);
  const s = await shop(p);
  assert.deepEqual(s.owned, ['pixel_knuckles']); assert.equal(s.bem, 150);
  await p.click('[data-tab="inv"]');
  assert.equal(await p.locator('.arm-card[data-w="pixel_knuckles"]').count(), 1);
  const note = await p.locator('.arm-note').textContent();
  assert.ok(note.includes('not an on-chain token'), note);
  await ctx.close();
});

await test('persistence across reloads, and migration of old v2.3 saves', async () => {
  const { ctx, p } = await open();
  await p.evaluate(() => window.BLADE_TEST.giveBem(400));
  await p.evaluate(() => window.BLADE_TEST.buy('data_spear'));
  await p.reload(); await p.waitForTimeout(400);
  let s = await shop(p);
  assert.deepEqual(s.owned, ['data_spear']); assert.equal(s.equip, 'data_spear'); assert.equal(s.bem, 210);
  await ctx.close();
  const b = await open('', { xp: 900, wins: 10, losses: 4, mastery: { steel: 3 } });
  s = await shop(b.p);
  assert.equal(s.v, 1); assert.equal(s.bem, 72, 'welcome grant for past play');
  const prog = await b.p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  assert.equal(prog.xp, 900); assert.equal(prog.wins, 10);
  await b.p.reload(); await b.p.waitForTimeout(300);
  assert.equal((await shop(b.p)).bem, 72, 'welcome grant only once');
  await b.ctx.close();
});

await test('equipped weapon is armed with sidegrade effects in arcade', async () => {
  const { ctx, p } = await open();
  await p.evaluate(() => window.BLADE_TEST.giveBem(300));
  await p.evaluate(() => window.BLADE_TEST.buy('data_spear'));
  await p.keyboard.press('Enter'); await p.waitForTimeout(3200);
  const a = await p.evaluate(() => window.BLADE_TEST.armed());
  assert.equal(a.weapon, 'data_spear'); assert.ok(a.fx && a.fx.reach === 1.18); assert.equal(a.speed, 0.92);
  assert.equal(await p.evaluate(() => window.BLADE_TEST.fair()), false);
  await ctx.close();
});

for (const [q, kind] of [['?c=7K4M', 'challenge'], ['?d=2026-12-31', 'daily'], ['?r=2026W53', 'raid'], ['?bs=1200&f=steel&s=42', 'beat-my-score']]) {
  await test('fair mode in ' + kind + ' link (' + q + '): weapon visible but cosmetic only', async () => {
    const { ctx, p } = await open('', { xp: 4000 });
    await p.evaluate(() => window.BLADE_TEST.giveBem(300));
    await p.evaluate(() => window.BLADE_TEST.buy('data_spear'));
        await p.evaluate(() => window.BLADE_TEST.equip(''));
    await p.goto(base + q); await p.waitForTimeout(500);
    assert.equal(await p.evaluate(() => window.BLADE_TEST.fair()), true);
    await p.evaluate(() => window.BLADE_TEST.equip(''));
    await p.keyboard.press('Enter'); await p.waitForTimeout(3200);
    const plain = await p.evaluate(() => window.BLADE_TEST.armed());
    await p.evaluate(() => window.BLADE_TEST.equip('data_spear'));
    await p.reload(); await p.waitForTimeout(500);
    await p.keyboard.press('Enter'); await p.waitForTimeout(3200);
    const armed = await p.evaluate(() => window.BLADE_TEST.armed());
    assert.equal(armed.weapon, 'data_spear', 'weapon still drawn');
    assert.equal(armed.fx, null, 'no stat effects');
    assert.equal(armed.speed, 1);
    assert.equal(armed.lightRx, plain.lightRx, 'reach unchanged');
    await p.click('#bArmory').catch(() => {});
    await ctx.close();
  });
}

await test('result codes keep their format with a weapon equipped', async () => {
  const codes = {};
  for (const armed of [false, true]) {
    const { ctx, p } = await open('?c=7K4M', { xp: 4000 });
    if (armed) {
      await p.evaluate(() => window.BLADE_TEST.giveBem(300));
      await p.evaluate(() => window.BLADE_TEST.buy('data_spear'));
    }
    await p.keyboard.press('Enter'); await p.waitForTimeout(3200);
    await p.evaluate(() => window.BLADE_TEST.forceOver(1)); await p.waitForTimeout(400);
    codes[armed] = await p.evaluate(() => window.BLADE_TEST.resultCode());
    await ctx.close();
  }
  assert.match(codes[false], /^BC-[A-Z2-9]{4}-[WL]\d\d-[A-Z0-9_]+-[A-Z0-9]+$/);
  assert.equal(codes[true], codes[false], 'same code with and without weapon');
});

await test('BEM icon is the embedded marble sprite (transparent outside the ball)', async () => {
  const { ctx, p } = await open();
  const src = await p.evaluate(() => document.querySelector('#bBem .bem-ico').src);
  assert.ok(src.startsWith('data:image/png'));
  const px = await p.evaluate(async () => {
    const img = document.querySelector('#bBem .bem-ico');
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    return { w: c.width, corner: d[3], center: Array.from(d.slice(((8 * c.width) + 8) * 4, ((8 * c.width) + 8) * 4 + 4)) };
  });
  assert.equal(px.w, 16); assert.equal(px.corner, 0); assert.equal(px.center[3], 255);
  await ctx.close();
});

await test('no console errors', async () => { assert.deepEqual(errors, []); });

console.log(passed + ' passed, ' + failed + ' failed');
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
