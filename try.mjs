// Local tester for BLADE CIRCUIT · 像素格斗 (Node.js 22+), based on the official try.mjs.
//   node try.mjs          interactive chat. Extra: /as <id> [name] switches user, /点 <data> taps a button, /定时 runs onSchedule.
//   node try.mjs --demo   scripted full flow: challenge -> join -> both report -> rankings -> push to the other player.

import readline from 'node:readline';
import { readFileSync } from 'node:fs';
import bot from './bot.js';
import { makeRaidCode, makeResultCode, weekKey } from './lib/shared.js';

const kv = new Map();
let currentUser = { id: 'me', name: '我' };
const log = [];

const fmt = (who, m) => {
  if (typeof m === 'string') return who + '：' + m;
  const { text = '', title, fields = [], buttons = [], image } = m;
  return [
    who + '：' + (title ?? ''),
    text,
    ...fields.map((f) => f.join('：')),
    image && '（图片）',
    ...buttons.map((row) => row.map((x) => '[' + x.label + ' → ' + (x.url ?? '/点 ' + x.data) + ']').join(' ')),
  ].filter(Boolean).join('\n');
};
const show = (who, m) => { const s = fmt(who, m); log.push(s); console.log('\n' + s); };

const b = {
  reply: (m) => show('回复(' + currentUser.id + ')', m),
  push: (to, m) => show('推送(' + to + ')', m),
  secret: (name) => process.env[name],
  kv: {
    get: async (k) => kv.get(k) ?? null,
    put: (k, v) => { kv.set(k, v); },
    delete: (k) => { kv.delete(k); },
    list: async (p, { limit = 100, after = '' } = {}) =>
      [...kv].filter(([k]) => k.startsWith(p) && k > after)
        .sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0))
        .slice(0, limit).map(([key, value]) => ({ key, value })),
  },
};

if (process.argv.includes('--demo')) {
  const now = Date.now();
  const tamjid = { id: 'tamjid', name: 'Tamjid' };
  const junchi = { id: 'junchi', name: 'Junchi' };
  const step = async (user, label, fn) => { currentUser = user; console.log('\n=== ' + user.name + ' ' + label); await fn(); };
  await step(tamjid, 'adds the bot', () => bot.onFriend(b, { user: tamjid, now }));
  await step(junchi, 'adds the bot', () => bot.onFriend(b, { user: junchi, now }));
  await step(tamjid, 'taps ⚔ Challenge friend', () => bot.onButton(b, { user: tamjid, data: 'ch:new', text: '', now }));
  const code = [...kv.keys()].find((k) => k.startsWith('c/')).slice(2);
  await step(junchi, 'sends the code BC-' + code, () => bot.onText(b, { user: junchi, text: 'BC-' + code, now }));
  const tamjidResult = makeResultCode(code, true, 2, 0, 'steel');
  const junchiResult = makeResultCode(code, false, 1, 2, 'junchi');
  await step(tamjid, 'reports ' + tamjidResult, () => bot.onText(b, { user: tamjid, text: tamjidResult, now }));
  await step(junchi, 'reports ' + junchiResult, () => bot.onText(b, { user: junchi, text: junchiResult, now }));
  await step(tamjid, 'sends 排行', () => bot.onText(b, { user: tamjid, text: '排行', now }));
  await step(junchi, 'taps rematch', () => bot.onButton(b, { user: junchi, data: 'ch:vs:tamjid', text: '', now }));
  await step(tamjid, 'opens 🐉 Boss Raid', () => bot.onButton(b, { user: tamjid, data: 'nav:raid', text: '', now }));
  const raidA = makeRaidCode(weekKey(now), 420, 'steel');
  const raidB = makeRaidCode(weekKey(now), 380, 'junchi');
  await step(tamjid, 'reports raid ' + raidA, () => bot.onText(b, { user: tamjid, text: raidA, now }));
  await step(junchi, 'reports raid ' + raidB, () => bot.onText(b, { user: junchi, text: raidB, now }));
  const all = log.join('\n');
  const checks = [
    ['challenge created', all.includes('挑战 BC-' + code)],
    ['friend joined + push to challenger', all.includes('接受了你的挑战')],
    ['first report recorded + push "your turn"', all.includes('已完成挑战 BC-' + code)],
    ['settled: winner push', all.includes('你赢了 Junchi')],
    ['settled: loser push names winner + fighter', all.includes('结果：Tamjid 获胜')],
    ['ranking updated', /Tamjid — 10\d\d/.test(all)],
    ['rematch invite pushed', all.includes('向你发起再战')],
    ['boss raid damage recorded', all.includes('世界Boss伤害已计入')],
  ];
  console.log('\n=== demo checks');
  let ok = true;
  for (const [name, pass] of checks) { console.log((pass ? 'PASS ' : 'FAIL ') + name); if (!pass) ok = false; }
  console.log('KV keys: ' + kv.size);
  process.exit(ok ? 0 : 1);
}

console.log('BLADE CIRCUIT local tester. Commands: /as <id> [name], /点 <data>, /定时');
await bot.onFriend?.(b, { user: currentUser, now: Date.now() });

for await (const raw of readline.createInterface({ input: process.stdin })) {
  const text = raw.trim();
  if (!text) continue;
  try {
    if (text.startsWith('/as ')) {
      const parts = text.slice(4).trim().split(/\s+/);
      currentUser = { id: parts[0], name: parts.slice(1).join(' ') || parts[0] };
      console.log('Switched user to ' + currentUser.id + ' (' + currentUser.name + ')');
    } else if (text === '/定时') {
      await bot.onSchedule?.(b, { now: Date.now() });
    } else if (text.startsWith('/点 ')) {
      await bot.onButton?.(b, { user: currentUser, text: '', data: text.slice(3), now: Date.now() });
    } else if (text.startsWith('/图 ')) {
      await bot.onImage?.(b, { user: currentUser, image: new Uint8Array(readFileSync(text.slice(3))), type: 'image/png', text: '', now: Date.now() });
    } else {
      await bot.onText?.(b, { user: currentUser, text, now: Date.now() });
    }
  } catch (e) {
    console.log('出错：' + e.message);
  }
}
