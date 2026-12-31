// Test suite for BLADE CIRCUIT · 像素格斗 Service Account (Node.js 22+).
// Checks the manifest against the official docs and validates EVERY reply/push against the card rules.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import bot from '../bot.js';
import { FIGHTERS, dailyKey, makeRaidCode, makeResultCode, parseRaidCode, parseResultCode, raidSetupFor, setupFor, todayKey, weekKey } from '../lib/shared.js';

const ROOT = new URL('..', import.meta.url).pathname;
const SITE = new URL('../blade/index.html', import.meta.url).pathname;
const ALLOWED = new Set(['v', 'runtime', 'name', 'entry', 'about', 'net', 'secrets', 'push', 'icon']);
const chars = (s) => Array.from(String(s)).length;
const bytes = (s) => Buffer.byteLength(String(s), 'utf8');

let passed = 0, failed = 0;
const allMessages = [];

async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✅ ' + name); }
  catch (e) { failed++; console.error('  ❌ ' + name + ': ' + (e.stack || e.message)); }
}

// ---- official card rules (https://service.tapetape.org/docs)
function validateMessage(msg, ctx) {
  allMessages.push({ ctx, msg });
  if (typeof msg === 'string') {
    assert.ok(chars(msg) >= 1 && chars(msg) <= 4000, ctx + ': text length');
    return;
  }
  assert.ok(msg && typeof msg === 'object', ctx + ': message type');
  for (const k of Object.keys(msg)) assert.ok(['text', 'image', 'title', 'fields', 'buttons'].includes(k), ctx + ': unknown message field ' + k);
  if (msg.title !== undefined) {
    assert.ok(typeof msg.title === 'string' && chars(msg.title) >= 1 && chars(msg.title) <= 60, ctx + ': title length ' + msg.title);
    assert.ok(!/[\r\n]/.test(msg.title), ctx + ': title newline');
  }
  if (msg.text !== undefined) assert.ok(typeof msg.text === 'string' && chars(msg.text) >= 1 && chars(msg.text) <= 4000, ctx + ': text');
  assert.ok(msg.text || msg.title || msg.image, ctx + ': empty message');
  if (msg.fields !== undefined) {
    assert.ok(Array.isArray(msg.fields) && msg.fields.length >= 1 && msg.fields.length <= 10, ctx + ': fields 1..10');
    for (const row of msg.fields) {
      assert.ok(Array.isArray(row) && row.length === 2, ctx + ': field row');
      assert.ok(typeof row[0] === 'string' && chars(row[0]) >= 1 && chars(row[0]) <= 20 && !/[\r\n]/.test(row[0]), ctx + ': field name ' + row[0]);
      assert.ok(typeof row[1] === 'string' && chars(row[1]) >= 1 && chars(row[1]) <= 200 && !/[\r\n]/.test(row[1]), ctx + ': field value ' + row[1]);
    }
  }
  if (msg.buttons !== undefined) {
    assert.ok(Array.isArray(msg.buttons) && msg.buttons.length >= 1 && msg.buttons.length <= 4, ctx + ': button rows 1..4');
    for (const row of msg.buttons) {
      assert.ok(Array.isArray(row) && row.length >= 1 && row.length <= 3, ctx + ': 1..3 buttons per row');
      for (const btn of row) {
        assert.ok(typeof btn.label === 'string' && chars(btn.label) >= 1 && chars(btn.label) <= 20 && !/[\r\n]/.test(btn.label), ctx + ': label ' + btn.label);
        const hasUrl = btn.url !== undefined, hasData = btn.data !== undefined;
        assert.ok(hasUrl !== hasData, ctx + ': button needs exactly one of url/data');
        if (hasUrl) assert.ok(/^(https:\/\/|tape:\/\/)/.test(btn.url) && chars(encodeURI(btn.url)) <= 2048, ctx + ': url ' + btn.url);
        else assert.ok(typeof btn.data === 'string' && btn.data.length > 0 && bytes(btn.data) <= 256, ctx + ': data');
      }
    }
  }
}

function harness() {
  const kv = new Map();
  let replies = [], pushes = [];
  const b = {
    reply: (m) => { validateMessage(m, 'reply'); replies.push(m); },
    push: (to, m) => { validateMessage(m, 'push:' + to); pushes.push({ to, msg: m }); },
    secret: () => { throw new Error('bot must not use secrets'); },
    kv: {
      get: async (k) => kv.get(k) ?? null,
      put: (k, v) => { assert.equal(typeof v, 'string'); assert.ok(k.length <= 512 && v.length <= 32768); kv.set(k, v); },
      delete: (k) => { kv.delete(k); },
      list: async (p, { limit = 100, after = '' } = {}) => [...kv].filter(([k]) => k.startsWith(p) && k > after)
        .sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).slice(0, limit).map(([key, value]) => ({ key, value })),
    },
  };
  const out = () => ({ replies: [...replies], pushes: [...pushes] });
  return {
    kv,
    async friend(user, now = Date.now()) { replies = []; pushes = []; await bot.onFriend(b, { user, now }); return out(); },
    async text(user, text, now = Date.now()) { replies = []; pushes = []; await bot.onText(b, { user, text, now }); return out(); },
    async button(user, data, now = Date.now(), text = '') { replies = []; pushes = []; await bot.onButton(b, { user, data, text, now }); return out(); },
    async schedule(now = Date.now()) { replies = []; pushes = []; await bot.onSchedule(b, { now }); return out(); },
  };
}

const flat = (o) => JSON.stringify(o);
const codes = (h) => [...h.kv.keys()].filter((k) => k.startsWith('c/')).map((k) => k.slice(2));
const A = { id: 'u-tamjid', name: 'Tamjid' };
const B = { id: 'u-junchi', name: 'Junchi' };
const C = { id: 'u-susan', name: '苏珊' };

console.log('BLADE CIRCUIT · 像素格斗 — Service Account tests\n');

await test('manifest: v1, runtime 1, allowed fields only, name/about limits, push, icon, no net/secrets', () => {
  const m = JSON.parse(readFileSync(join(ROOT, 'tapetape-service.json'), 'utf8'));
  for (const k of Object.keys(m)) assert.ok(ALLOWED.has(k), 'disallowed field ' + k);
  assert.equal(m.v, 1); assert.equal(m.runtime, 1);
  assert.equal(m.name, 'BLADE CIRCUIT · 像素格斗');
  assert.ok(chars(m.name) >= 1 && chars(m.name) <= 30);
  assert.ok(chars(m.about) <= 200 && /[\u4e00-\u9fff]/.test(m.about));
  assert.equal(m.entry, 'bot.js');
  assert.equal(m.push, true);
  assert.equal(m.net, undefined); assert.equal(m.secrets, undefined);
  const icon = readFileSync(join(ROOT, m.icon));
  assert.equal(icon.toString('hex', 0, 8), '89504e470d0a1a0a');
  const w = icon.readUInt32BE(16), h = icon.readUInt32BE(20);
  assert.equal(w, h); assert.ok(w >= 128 && w <= 512); assert.ok(icon.length <= 32 * 1024);
});

await test('code files: only .js runtime files, allowed names, size limits, no node/npm imports, no fetch, no wallet code', () => {
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
  walk(ROOT);
  let total = 0, count = 0;
  for (const f of files) {
    const rel = relative(ROOT, f);
    if (!rel.endsWith('.js')) continue;
    count++; total += statSync(f).size;
    assert.ok(/^[A-Za-z0-9._\-/]+$/.test(rel), 'bad filename ' + rel);
    assert.ok(statSync(f).size <= 512 * 1024);
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/from\s+['"]([^'"]+)['"]/g)) assert.ok(m[1].startsWith('./') || m[1].startsWith('../'), rel + ' imports ' + m[1]);
    assert.ok(!/\bfetch\s*\(/.test(src), rel + ' uses fetch');
    assert.ok(!/ethereum|wallet|personal_sign|approve\(|privateKey|mnemonic/i.test(src), rel + ' mentions wallet');
    assert.ok(!/b\.secret\(/.test(src), rel + ' uses secrets');
  }
  assert.ok(count <= 300 && total <= 2 * 1024 * 1024);
});

await test('game roster order matches bot roster (opponent derivation agrees)', () => {
  const html = readFileSync(SITE, 'utf8');
  const ids = [...html.matchAll(/\{"id": "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, FIGHTERS.map((f) => f.id));
  assert.ok(html.includes('TapeTape lobby bridge'));
  assert.ok(!/(src|href)=["']https?:/i.test(html), 'game has external URLs');
});

await test('greeting is Chinese first, bilingual hint, with Play / Challenge / Rankings / Daily / Help', async () => {
  const h = harness();
  const { replies } = await h.friend(A);
  assert.equal(replies.length, 1);
  const m = replies[0];
  assert.ok(/欢迎来到 BLADE CIRCUIT/.test(m.title));
  assert.ok(/[\u4e00-\u9fff]/.test(m.text) && /English/.test(m.text));
  const btns = m.buttons.flat();
  assert.ok(btns.some((x) => x.url === 'https://0xweb3ti.github.io/blade-circuit/blade/'));
  for (const d of ['ch:new', 'nav:rank', 'nav:help']) assert.ok(btns.some((x) => x.data === d), d);
  assert.ok(btns.some((x) => x.url && x.url.includes('/blade/?d=')));
});

await test('typed commands work (old app versions): 帮助/help, 排行/rank, 每日/daily, 挑战/challenge, menu', async () => {
  const h = harness();
  await h.friend(C);
  for (const [cmd, re] of [['帮助', /帮助/], ['help', /帮助/], ['排行', /排行榜/], ['rank', /排行榜/], ['每日', /每日挑战/], ['daily', /每日挑战/], ['菜单', /BLADE CIRCUIT/], ['我的', /还没有挑战/]]) {
    const { replies } = await h.text(C, cmd);
    assert.ok(replies.length >= 1 && re.test(flat(replies)), cmd + ' -> ' + flat(replies));
  }
  const { replies } = await h.text(C, '挑战');
  assert.ok(/挑战 BC-/.test(replies[0].title));
});

await test('language toggle switches to English and back', async () => {
  const h = harness();
  await h.friend(A);
  let r = await h.button(A, 'set:lang');
  assert.ok(/Welcome|Pick a button/.test(r.replies[0].text));
  r = await h.text(A, 'lang');
  assert.ok(/选择下面的按钮/.test(r.replies[0].text));
});

await test('challenge create -> friend joins by typed code -> challenger gets push', async () => {
  const h = harness();
  await h.friend(A); await h.friend(B);
  const c = await h.button(A, 'ch:new');
  const code = codes(h)[0];
  assert.match(code, /^[A-HJ-NP-Z2-9]{4}$/);
  const play = c.replies[0].buttons[0][0];
  const s = setupFor(code);
  assert.equal(play.url, 'https://0xweb3ti.github.io/blade-circuit/blade/?c=' + code + '&f=' + s.opp + '&s=' + s.seed);
  assert.ok(c.replies[0].text.includes('BC-' + code));
  const j = await h.text(B, 'bc-' + code.toLowerCase());
  assert.ok(j.replies[0].text.includes('你已加入 Tamjid'));
  assert.ok(j.replies[0].buttons[0][0].url.includes('&vs=Tamjid'));
  assert.equal(j.pushes.length, 1);
  assert.equal(j.pushes[0].to, A.id);
  assert.ok(j.pushes[0].msg.title.includes('Junchi 接受了你的挑战'));
  // joining again is idempotent
  const again = await h.text(B, '加入 BC-' + code);
  assert.equal(again.pushes.length, 0);
});

await test('join errors: unknown code, own code, third player, expired', async () => {
  const h = harness();
  await h.friend(A); await h.friend(B); await h.friend(C);
  let r = await h.text(B, 'BC-ZZZZ');
  assert.ok(/找不到挑战/.test(r.replies[0]));
  await h.button(A, 'ch:new');
  const code = codes(h)[0];
  r = await h.text(A, code);
  assert.ok(/等待好友加入/.test(flat(r.replies)));
  await h.text(B, code);
  r = await h.text(C, code);
  assert.ok(/已经有对手/.test(r.replies[0]));
  // expired
  const h2 = harness();
  await h2.friend(A); await h2.button(A, 'ch:new', 1000);
  const code2 = codes(h2)[0];
  r = await h2.text(B, code2, 1000 + 49 * 3600 * 1000);
  assert.ok(/已过期/.test(r.replies[0]));
});

await test('result reporting: first report stored + nudges opponent; second settles, updates ELO/rivalry, pushes other', async () => {
  const h = harness();
  await h.friend(A); await h.friend(B);
  await h.button(A, 'ch:new');
  const code = codes(h)[0];
  // report before anyone joined
  let r = await h.text(A, makeResultCode(code, true, 2, 0, 'steel'));
  assert.ok(/还没有好友加入/.test(r.replies[0]));
  await h.text(B, code);
  r = await h.text(A, makeResultCode(code, true, 2, 0, 'steel'));
  assert.ok(/已记录你的结果/.test(r.replies[0].title));
  assert.equal(r.pushes[0].to, B.id);
  assert.ok(/轮到你了/.test(r.pushes[0].msg.text));
  // duplicate report ignored
  r = await h.text(A, makeResultCode(code, false, 0, 2, 'steel'));
  assert.ok(/已经提交过/.test(r.replies[0]));
  r = await h.text(B, makeResultCode(code, true, 2, 1, 'junchi').toLowerCase());
  const c = JSON.parse(h.kv.get('c/' + code));
  assert.equal(c.st, 'done'); assert.equal(c.res, A.id);
  assert.equal(r.pushes.length, 1); assert.equal(r.pushes[0].to, A.id);
  const ua = JSON.parse(h.kv.get('u/' + A.id)), ub = JSON.parse(h.kv.get('u/' + B.id));
  assert.equal(ua.e, 1016); assert.equal(ub.e, 984);
  assert.equal(ua.w, 1); assert.equal(ub.l, 1);
  assert.deepEqual(ua.rv[B.id], { n: 'Junchi', w: 1, l: 0, d: 0 });
  const top = JSON.parse(h.kv.get('lb/top'));
  assert.equal(top[0].id, A.id);
  const rank = await h.text(B, '排行');
  assert.ok(rank.replies[0].text.includes('Tamjid — 1016'));
  assert.ok(rank.replies[0].text.includes('宿敌：Tamjid (0-1)'));
});

await test('loser push says who beat them and with which fighter; draw works', async () => {
  const h = harness();
  await h.friend(A); await h.friend(B);
  await h.button(A, 'ch:new');
  const code = codes(h)[0];
  await h.text(B, code);
  await h.text(B, makeResultCode(code, false, 0, 2, 'lattice'));
  const r = await h.text(A, makeResultCode(code, true, 2, 1, 'steel'));
  assert.equal(r.pushes[0].to, B.id);
  assert.ok(r.pushes[0].msg.title.includes('Tamjid 用 塔姆吉德 打败了你'), r.pushes[0].msg.title);
  assert.ok(r.pushes[0].msg.buttons[0].some((x) => x.data === 'ch:vs:' + A.id));

  const h2 = harness();
  await h2.friend(A); await h2.friend(B);
  await h2.button(A, 'ch:new');
  const c2 = codes(h2)[0];
  await h2.text(B, c2);
  await h2.text(A, makeResultCode(c2, true, 2, 1, 'pony'));
  const r2 = await h2.text(B, makeResultCode(c2, true, 2, 1, 'tina'));
  assert.equal(JSON.parse(h2.kv.get('c/' + c2)).res, 'draw');
  assert.ok(/平局/.test(r2.pushes[0].msg.title));
  assert.equal(JSON.parse(h2.kv.get('u/' + A.id)).e, 1000);
});

await test('rematch pushes an invite to the rival; rival taps join', async () => {
  const h = harness();
  await h.friend(A); await h.friend(B);
  const r = await h.button(B, 'ch:vs:' + A.id);
  assert.equal(r.pushes[0].to, A.id);
  assert.ok(/向你发起再战/.test(r.pushes[0].msg.title));
  const join = r.pushes[0].msg.buttons[0][0].data;
  const j = await h.button(A, join);
  assert.ok(/你已加入 Junchi/.test(j.replies[0].text));
});

await test('result for someone else\'s challenge is rejected', async () => {
  const h = harness();
  await h.friend(A); await h.friend(B); await h.friend(C);
  await h.button(A, 'ch:new');
  const code = codes(h)[0];
  await h.text(B, code);
  const r = await h.text(C, makeResultCode(code, true, 2, 0, 'susan'));
  assert.ok(/别人的挑战/.test(r.replies[0]));
});

await test('invalid input: bad checksum, impossible score, unknown fighter, gibberish', async () => {
  const h = harness();
  await h.friend(A);
  const good = makeResultCode('7K4M', true, 2, 1, 'steel');
  const bad = good.slice(0, -1) + (good.endsWith('0') ? '1' : '0');
  let r = await h.text(A, bad);
  assert.ok(/校验失败/.test(r.replies[0]), r.replies[0]);
  assert.equal(parseResultCode('BC-7K4M-W12-STEEL-' + good.slice(-3)).error, 'score');
  r = await h.text(A, 'BC-7K4M-W21-NOBODY-000');
  assert.ok(/校验失败|格式不对/.test(r.replies[0]));
  r = await h.text(A, 'blah blah');
  assert.ok(/没看懂/.test(r.replies[0].title));
  r = await h.button(A, 'tampered:data', Date.now(), '');
  assert.ok(r.replies.length === 1);
  r = await h.text(A, '');
  assert.ok(r.replies.length === 1);
});

await test('daily fight: shared opponent, one result per day, daily ranking, old day rejected', async () => {
  const h = harness();
  const now = Date.now();
  const day = todayKey(now);
  await h.friend(A); await h.friend(B);
  const d = await h.text(A, '每日');
  const s = setupFor(dailyKey(day));
  assert.equal(d.replies[0].buttons[0][0].url, 'https://0xweb3ti.github.io/blade-circuit/blade/?d=' + day + '&f=' + s.opp + '&s=' + s.seed);
  let r = await h.text(A, makeResultCode(dailyKey(day), false, 1, 2, 'sage'));
  assert.ok(/已记录/.test(r.replies[0].title));
  r = await h.text(B, makeResultCode(dailyKey(day), true, 2, 0, 'phoenix'));
  r = await h.text(B, makeResultCode(dailyKey(day), true, 2, 0, 'phoenix'));
  assert.ok(/已经提交过/.test(r.replies[0]));
  const rank = await h.text(A, 'rank');
  const txt = rank.replies[0].text;
  assert.ok(txt.indexOf('Junchi — 胜 2-0') < txt.indexOf('Tamjid — 负 1-2'), txt);
  const old = todayKey(now - 3 * 86400 * 1000);
  r = await h.text(C, makeResultCode(dailyKey(old), true, 2, 0, 'tina'));
  assert.ok(/已经过期/.test(r.replies[0]));
});

await test('limits: max 3 open challenges per user, cancel works', async () => {
  const h = harness();
  await h.friend(A);
  for (let i = 0; i < 3; i++) await h.button(A, 'ch:new');
  const r = await h.button(A, 'ch:new');
  assert.ok(/等待中的挑战/.test(r.replies[0]));
  assert.equal(codes(h).length, 3);
  await h.text(A, '取消');
  assert.equal(codes(h).length, 0);
});

await test('cleanup removes expired challenges and old daily boards; KV stays small', async () => {
  const h = harness();
  const now = Date.now();
  await h.friend(A);
  await h.button(A, 'ch:new', now);
  h.kv.set('dl/2026-01-01', '[]');
  await h.schedule(now + 50 * 3600 * 1000);
  assert.equal(codes(h).length, 0);
  assert.equal(h.kv.get('dl/2026-01-01'), undefined);
  let size = 0; for (const [k, v] of h.kv) size += k.length + v.length;
  assert.ok(h.kv.size < 10000 && size < 1024 * 1024);
});

await test('long / hostile names never break card limits', async () => {
  const h = harness();
  const long = { id: 'x1', name: '超长名字'.repeat(30) + '\n换行' };
  const long2 = { id: 'x2', name: 'B'.repeat(200) };
  await h.friend(long); await h.friend(long2);
  await h.button(long, 'ch:new');
  const code = codes(h)[0];
  await h.text(long2, code);
  await h.text(long, makeResultCode(code, true, 2, 0, 'steel'));
  await h.text(long2, makeResultCode(code, false, 1, 2, 'susan'));
  await h.button(long2, 'ch:vs:x1');
  for (const u of [long, long2]) { await h.text(u, '排行'); await h.text(u, '我的'); await h.text(u, '帮助'); }
});


await test('weekly Boss Raid: shared HP, contributors, daily 3-run cap, boss defeat celebration & gentle push', async () => {
  const h = harness();
  const now = Date.UTC(2026, 11, 31, 4, 0, 0); // 2026-12-31 12:00 UTC+8
  const wk = weekKey(now);
  await h.friend(A, now); await h.friend(B, now);
  let r = await h.button(A, 'nav:raid', now);
  assert.ok(/世界Boss/.test(r.replies[0].title));
  assert.ok(r.replies[0].buttons[0][0].url.includes('?r=' + wk));
  // Player A deals 900 x 3 = 2700 DMG (hits daily cap of 3)
  for (let i = 0; i < 3; i++) {
    r = await h.text(A, makeRaidCode(wk, 900, 'steel'), now);
    assert.ok(/伤害已计入/.test(r.replies[0].title));
  }
  // 4th run on same day rejected
  r = await h.text(A, makeRaidCode(wk, 500, 'steel'), now);
  assert.ok(/已经提交满 3 次/.test(r.replies[0]));
  // Player B deals 900 x 2 = 1800 DMG (total 4500, 500 HP left)
  await h.text(B, makeRaidCode(wk, 900, 'junchi'), now);
  await h.text(B, makeRaidCode(wk, 900, 'junchi'), now);
  // Player B lands killing blow (600 DMG >= 500 HP left)
  r = await h.text(B, makeRaidCode(wk, 600, 'junchi'), now);
  assert.ok(/终结了本周世界Boss/.test(r.replies[0].title));
  assert.equal(r.pushes.length, 1);
  assert.equal(r.pushes[0].to, A.id);
  assert.ok(/全服世界Boss已被击杀/.test(r.pushes[0].msg.title));
  // Slayer badge awarded to B
  const pB = JSON.parse(h.kv.get('u/' + B.id));
  assert.ok(pB.bd.includes('slayer'));
  // Wrong week rejected
  r = await h.text(A, makeRaidCode('2025W01', 400, 'steel'), now);
  assert.ok(/本周是/.test(r.replies[0]));
});

await test('raid code validation: bad checksum, out-of-range dmg, unknown fighter rejected', async () => {
  const h = harness();
  const wk = weekKey(Date.now());
  await h.friend(A);
  const valid = makeRaidCode(wk, 350, 'steel');
  const badChk = valid.slice(0, -1) + (valid.endsWith('0') ? '1' : '0');
  assert.equal(parseRaidCode(badChk).error, 'checksum');
  assert.equal(parseRaidCode('BC-R' + wk + '-D0-STEEL-AAA').error, 'dmg');
  assert.equal(parseRaidCode('BC-R' + wk + '-D300-NOONE-AAA').error, 'fighter');
  let r = await h.text(A, badChk);
  assert.ok(/校验失败/.test(r.replies[0]));
  r = await h.text(A, 'BC-R' + wk + '-D9999-STEEL-AAA');
  assert.ok(/格式有误/.test(r.replies[0]));
});

await test('weekly season leaderboard, rollover champion crown & cleanup of old weeks', async () => {
  const h = harness();
  const w1 = Date.UTC(2026, 11, 24, 4, 0, 0); // Week 52
  const w2 = Date.UTC(2026, 11, 31, 4, 0, 0); // Week 53
  const w5 = Date.UTC(2027, 0, 21, 4, 0, 0);  // 3+ weeks later
  const wk1 = weekKey(w1);
  await h.friend(A, w1); await h.friend(B, w1);
  await h.text(A, makeRaidCode(wk1, 600, 'steel'), w1);
  await h.text(B, makeRaidCode(wk1, 200, 'junchi'), w1);
  // In week 2, schedule rollover crowns A as last season champion
  await h.schedule(w2);
  const pA = JSON.parse(h.kv.get('u/' + A.id));
  assert.ok(pA.bd.includes('champ'));
  const rk = await h.text(B, '排行', w2);
  assert.ok(/上周赛季霸主/.test(rk.replies[0].text) && /Tamjid/.test(rk.replies[0].text));
  // Cleanup prunes old season & raid keys after 3+ weeks
  await h.schedule(w5);
  assert.equal(h.kv.get('rd/' + wk1), undefined);
  assert.equal(h.kv.get('lb/s/' + wk1), undefined);
});

await test('daily streak & 3 daily missions grant +25 season bonus and display in profile', async () => {
  const h = harness();
  const now = Date.UTC(2026, 11, 31, 4, 0, 0);
  const day = todayKey(now);
  const wk = weekKey(now);
  await h.friend(A, now); await h.friend(B, now);
  // 1. Daily fight
  await h.text(A, makeResultCode(dailyKey(day), true, 2, 0, 'steel'), now);
  // 2. Boss Raid
  await h.text(A, makeRaidCode(wk, 300, 'steel'), now);
  // 3. Friend challenge settled
  await h.button(A, 'ch:new', now);
  const code = codes(h)[0];
  await h.text(B, code, now);
  await h.text(A, makeResultCode(code, true, 2, 0, 'steel'), now);
  await h.text(B, makeResultCode(code, false, 0, 2, 'junchi'), now);
  const pA = JSON.parse(h.kv.get('u/' + A.id));
  assert.equal(pA.ds, 1);
  assert.equal(pA.ms.claimed, 1);
  const prof = await h.text(A, '任务', now);
  assert.ok(flat(prof.replies).includes('3/3'));
});

await test('v1 data migration preserves existing ELO, wins, losses, rivalries and upgrades safely', async () => {
  const h = harness();
  const now = Date.UTC(2026, 11, 31, 4, 0, 0);
  // Seed a raw v1 user record (no ds, bds, dd, swk, sp, rd, bd, ms fields)
  h.kv.set('u/' + A.id, JSON.stringify({
    id: A.id, n: 'Tamjid', lang: 'zh', e: 1288, w: 9, l: 2, d: 1, s: 4, bs: 6,
    rv: { 'u-junchi': { n: 'Junchi', w: 3, l: 1, d: 0 } }, dy: null, t: now - 86400000,
  }));
  const r = await h.text(A, '战绩', now);
  const flatR = flat(r.replies);
  assert.ok(flatR.includes('1288 ELO'), 'preserved ELO');
  assert.ok(flatR.includes('9胜 2负 1平'), 'preserved W/L/D');
  assert.ok(flatR.includes('Junchi (3-1)'), 'preserved rival');
  const migrated = JSON.parse(h.kv.get('u/' + A.id));
  assert.equal(migrated.e, 1288);
  assert.equal(migrated.ds, 0);
  assert.ok(Array.isArray(migrated.bd));
});

await test('every message emitted in this run passed card validation (' + allMessages.length + ' messages)', () => {
  assert.ok(allMessages.length > 40);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
