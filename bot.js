// BLADE CIRCUIT · 像素格斗 — TapeTape Service Account (runtime 1)
// Spec: https://service.tapetape.org/docs
//
// The bot is the lobby: it creates friend challenges (short codes + Play links into the
// BLADE CIRCUIT game on DeWEB), takes back result codes, keeps ELO, rivalries and the
// daily fight ranking, and pushes results to the other player. Every button action also
// works as a typed command, because older TapeTape versions show cards as plain text.

import { buildCard } from './lib/card.js';
import {
  CODE_ALPHABET,
  FIGHTERS,
  GAME_URL,
  challengeUrl,
  dailyKey,
  dailyUrl,
  dayFromDailyKey,
  fighterName,
  looksLikeResultCode,
  parseChallengeCode,
  parseResultCode,
  setupFor,
  todayKey,
} from './lib/shared.js';

const CHALLENGE_TTL = 48 * 3600 * 1000; // open challenges expire after 48 h
const REPORT_GRACE = 7 * 24 * 3600 * 1000; // finished challenges kept 7 days (for disputes / rematch info)
const MAX_OPEN_PER_USER = 3;
const MAX_RIVALS = 8;
const TOP_N = 50;
const DAILY_KEEP_DAYS = 7;

// ---------------------------------------------------------------- small helpers

function parseJson(raw, fallback = null) {
  if (typeof raw !== 'string' || !raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

function clean(s, max = 18) {
  return String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max);
}

function safeName(user, lang) {
  const n = clean(user && user.name, 18);
  return n || (lang === 'zh' ? '匿名玩家' : 'Player');
}

function detectLang() {
  // Chinese first: everyone starts in Chinese; the 🌐 button or 「语言」 switches to English.
  return 'zh';
}

function eloDelta(a, b, scoreA, k = 32) {
  const expected = 1 / (1 + Math.pow(10, (b - a) / 400));
  return Math.round(k * (scoreA - expected));
}

function rankTitle(elo, lang) {
  const tiers = [
    [1500, '👑', 'Legend', '传奇'],
    [1300, '💎', 'Master', '大师'],
    [1150, '🥇', 'Gold', '黄金'],
    [1020, '🥈', 'Silver', '白银'],
    [0, '🥉', 'Bronze', '青铜'],
  ];
  const t = tiers.find((x) => elo >= x[0]);
  return t[1] + ' ' + (lang === 'zh' ? t[3] : t[2]);
}

function score(rep) {
  // Higher is better: a win beats a loss; among wins, fewer rounds lost is better;
  // among losses, more rounds won is better.
  return (rep.w ? 100 : 0) + (rep.w ? 2 - rep.o : rep.m);
}

// ---------------------------------------------------------------- storage

async function getUser(b, user, now, hint = '') {
  const p = parseJson(await b.kv.get('u/' + user.id));
  if (p) {
    if (user.name) p.n = safeName(user, p.lang);
    p.t = now;
    return p;
  }
  const lang = detectLang(user);
  return { id: user.id, n: safeName(user, lang), lang, e: 1000, w: 0, l: 0, d: 0, s: 0, bs: 0, rv: {}, dy: null, t: now };
}

function saveUser(b, p) {
  const rv = Object.entries(p.rv || {});
  if (rv.length > MAX_RIVALS) {
    rv.sort((x, y) => (y[1].w + y[1].l + y[1].d) - (x[1].w + x[1].l + x[1].d));
    p.rv = Object.fromEntries(rv.slice(0, MAX_RIVALS));
  }
  b.kv.put('u/' + p.id, JSON.stringify(p));
}

async function listAll(b, prefix, cap = 2000) {
  const out = [];
  let after = '';
  while (out.length < cap) {
    const page = await b.kv.list(prefix, { limit: 1000, after });
    out.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1].key;
  }
  return out;
}

async function updateTop(b, p) {
  const list = parseJson(await b.kv.get('lb/top'), []);
  const entry = { id: p.id, n: p.n, e: p.e, w: p.w, l: p.l };
  const i = list.findIndex((x) => x.id === p.id);
  if (i >= 0) list[i] = entry; else list.push(entry);
  list.sort((x, y) => y.e - x.e || y.w - x.w);
  b.kv.put('lb/top', JSON.stringify(list.slice(0, TOP_N)));
}

async function loadDaily(b, day) {
  return parseJson(await b.kv.get('dl/' + day), []);
}

function dailyScore(x) {
  return (x.w ? 100 : 0) + (x.w ? 2 - x.o : x.m);
}

async function saveDailyEntry(b, day, p, rep, now) {
  const list = await loadDaily(b, day);
  if (list.some((x) => x.id === p.id)) return false;
  list.push({ id: p.id, n: p.n, w: rep.w, m: rep.m, o: rep.o, f: rep.f, at: now });
  list.sort((x, y) => dailyScore(y) - dailyScore(x) || x.at - y.at);
  b.kv.put('dl/' + day, JSON.stringify(list.slice(0, TOP_N)));
  return true;
}

function recordRival(p, oppId, oppName, outcome) {
  if (!p.rv) p.rv = {};
  const r = p.rv[oppId] || { n: oppName, w: 0, l: 0, d: 0 };
  r.n = oppName || r.n;
  r[outcome] += 1;
  p.rv[oppId] = r;
}

function topRival(p) {
  const rv = Object.entries(p.rv || {});
  if (!rv.length) return null;
  rv.sort((x, y) => (y[1].w + y[1].l + y[1].d) - (x[1].w + x[1].l + x[1].d));
  return rv[0][1];
}

// ---------------------------------------------------------------- text

const L = {
  en: {
    play: '▶ Play BLADE CIRCUIT',
    challenge: '⚔ Challenge friend',
    rank: '🏆 Rankings',
    daily: '📅 Daily fight',
    help: '❓ Help',
    lobby: '🏠 Lobby',
    lang: '🌐 中文',
    my: '📊 My record',
    rematchWith: (n) => ('🔁 Rematch ' + n).slice(0, 20),
    cancel: '✖ Cancel',
  },
  zh: {
    play: '▶ 开始游戏',
    challenge: '⚔ 挑战好友',
    rank: '🏆 排行榜',
    daily: '📅 每日挑战',
    help: '❓ 帮助',
    lobby: '🏠 大厅',
    lang: '🌐 English',
    my: '📊 我的战绩',
    rematchWith: (n) => ('🔁 再战 ' + n).slice(0, 20),
    cancel: '✖ 取消',
  },
};

function lobbyButtons(p, now) {
  const t = L[p.lang];
  const day = todayKey(now);
  const ds = setupFor(dailyKey(day));
  return [
    [{ label: t.play, url: GAME_URL }],
    [{ label: t.challenge, data: 'ch:new' }, { label: t.rank, data: 'nav:rank' }],
    [{ label: t.daily, url: dailyUrl(day, ds.opp, ds.seed) }, { label: t.help, data: 'nav:help' }, { label: t.lang, data: 'set:lang' }],
  ];
}

function lobbyCard(p, now, welcome) {
  const zh = p.lang === 'zh';
  const day = todayKey(now);
  const ds = setupFor(dailyKey(day));
  const d = p.dy && p.dy.day === day ? p.dy : null;
  const dailyStr = d ? (d.w ? '✅' : '❌') + ' ' + d.m + '-' + d.o : (zh ? '未挑战' : 'not played');
  const text = zh
    ? 'TapeTape 里的社交像素格斗：和好友用挑战码对战，比每日挑战，冲排行榜。\n' +
      '▶ 开始游戏 打开 BLADE CIRCUIT（27 位社区角色）。\n' +
      '⚔ 挑战好友 生成挑战码，发给好友。\n' +
      '好友把挑战码发给我即可加入。打完把游戏给出的结果码发给我。\n' +
      'English: tap ▶ Play, ⚔ Challenge friend, or type "help".'
    : 'Social pixel fighting inside TapeTape: challenge friends with a code, fight the daily opponent, climb the rankings.\n' +
      '▶ Play opens BLADE CIRCUIT (27 community fighters).\n' +
      '⚔ Challenge friend makes a code to send to a friend.\n' +
      'Your friend sends me the code to join. After the match, send me the result code from the game.\n' +
      '中文：点 ▶ 开始游戏、⚔ 挑战好友，或发送「帮助」。';
  return buildCard({
    title: welcome ? (zh ? '欢迎来到 BLADE CIRCUIT · 像素格斗！' : 'Welcome to BLADE CIRCUIT · 像素格斗!') : 'BLADE CIRCUIT · 像素格斗',
    text: welcome ? text : (zh ? '选择下面的按钮，或直接输入指令（帮助 / 挑战 / 排行 / 每日）。' : 'Pick a button, or type a command (help / challenge / rank / daily).'),
    fields: [
      [zh ? '评分' : 'Rating', p.e + ' ELO · ' + rankTitle(p.e, p.lang)],
      [zh ? '战绩' : 'Record', p.w + (zh ? '胜 ' : 'W ') + p.l + (zh ? '负 ' : 'L ') + p.d + (zh ? '平' : 'D')],
      [zh ? '今日挑战' : 'Daily fight', dailyStr + ' · vs ' + fighterName(ds.opp, p.lang)],
    ],
    buttons: lobbyButtons(p, now),
  });
}

// ---------------------------------------------------------------- challenges

function randomCode() {
  const buf = new Uint32Array(4);
  crypto.getRandomValues(buf);
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_ALPHABET[buf[i] % CODE_ALPHABET.length];
  return s;
}

async function openChallengesOf(b, uid, now) {
  const rows = await listAll(b, 'c/');
  return rows
    .map((r) => parseJson(r.value))
    .filter((c) => c && c.a === uid && !c.b && c.st === 'open' && now - c.t0 < CHALLENGE_TTL);
}

function challengeCard(p, c, now, role) {
  const zh = p.lang === 'zh';
  const t = L[p.lang];
  const other = role === 'a' ? c.bn : c.an;
  const url = challengeUrl(c.code, c.opp, c.seed, other || '');
  const hours = Math.max(1, Math.round((CHALLENGE_TTL - (now - c.t0)) / 3600000));
  const text = role === 'a'
    ? (zh
      ? '把这个挑战码发给好友：\n\nBC-' + c.code + '\n\n好友添加本服务号后，直接发送 BC-' + c.code + ' 即可加入。你们面对同一个电脑对手 ' + fighterName(c.opp, 'zh') + '，成绩更好的一方获胜。'
      : 'Send this challenge code to your friend:\n\nBC-' + c.code + '\n\nThey add this Service Account and send BC-' + c.code + ' to join. You both face the same CPU opponent, ' + fighterName(c.opp, 'en') + '. The better result wins.')
    : (zh
      ? '你已加入 ' + c.an + ' 的挑战。你们面对同一个电脑对手 ' + fighterName(c.opp, 'zh') + '，成绩更好的一方获胜。打完把游戏给出的结果码发给我。'
      : 'You joined ' + c.an + '\'s challenge. You both face the same CPU opponent, ' + fighterName(c.opp, 'en') + '. The better result wins. After the match, send me the result code from the game.');
  return buildCard({
    title: (zh ? '⚔ 挑战 BC-' : '⚔ Challenge BC-') + c.code,
    text,
    fields: [
      [zh ? '对手角色' : 'CPU opponent', fighterName(c.opp, p.lang)],
      [zh ? '状态' : 'Status', c.b ? (zh ? '已加入：' : 'joined by ') + c.bn : (zh ? '等待好友加入 · ' + hours + ' 小时内有效' : 'waiting for friend · ' + hours + ' h left')],
    ],
    buttons: [
      [{ label: zh ? '▶ 开始挑战' : '▶ Play challenge', url }],
      [{ label: t.lobby, data: 'nav:home' }, ...(role === 'a' && !c.b ? [{ label: t.cancel, data: 'ch:cancel:' + c.code }] : [])],
    ],
  });
}

async function createChallenge(b, p, now, vsId) {
  const zh = p.lang === 'zh';
  const open = await openChallengesOf(b, p.id, now);
  if (open.length >= MAX_OPEN_PER_USER) {
    b.reply(zh ? '你已有 ' + open.length + ' 个等待中的挑战。先把它们发给好友，或发送「取消」关闭。' : 'You already have ' + open.length + ' open challenges. Share them first, or send "cancel" to close them.');
    b.reply(challengeCard(p, open[0], now, 'a'));
    return;
  }
  let code = '';
  for (let i = 0; i < 12; i++) {
    const cand = randomCode();
    if (!(await b.kv.get('c/' + cand))) { code = cand; break; }
  }
  if (!code) { b.reply(zh ? '暂时无法生成挑战码，请稍后再试。' : 'Could not create a code right now, please try again.'); return; }
  const setup = setupFor(code);
  const c = { code, a: p.id, an: p.n, b: '', bn: '', opp: setup.opp, seed: setup.seed, t0: now, st: 'open', ra: null, rb: null, res: '' };
  b.kv.put('c/' + code, JSON.stringify(c));
  b.reply(challengeCard(p, c, now, 'a'));
  if (vsId && vsId !== p.id) {
    // Rematch: invite the rival directly in their private chat (skipped if they removed the bot).
    const vl = await langOf(b, vsId);
    const vz = vl === 'zh';
    b.push(vsId, buildCard({
      title: vz ? '🔁 ' + p.n + ' 向你发起再战' : '🔁 ' + p.n + ' wants a rematch',
      text: vz
        ? '新挑战 BC-' + code + '：点「接受挑战」加入，然后打开游戏对战。'
        : 'New challenge BC-' + code + ': tap Join to accept, then open the game and fight.',
      buttons: [[
        { label: vz ? '⚔ 接受挑战' : '⚔ Join rematch', data: 'join:' + code },
        { label: vz ? '▶ 打开游戏' : '▶ Open game', url: challengeUrl(code, c.opp, c.seed, p.n) },
      ]],
    }));
  }
}

async function joinChallenge(b, p, code, now) {
  const zh = p.lang === 'zh';
  const c = parseJson(await b.kv.get('c/' + code));
  if (!c || c.st === 'cancelled') {
    b.reply(zh ? '找不到挑战 BC-' + code + '。请检查挑战码，或点 ⚔ 挑战好友 新建一个。' : 'Challenge BC-' + code + ' not found. Check the code, or tap ⚔ Challenge friend to make a new one.');
    return;
  }
  if (c.a === p.id) {
    if (c.st === 'done') { b.reply(resultSummary(p, c)); return; }
    b.reply(challengeCard(p, c, now, 'a'));
    return;
  }
  if (c.b === p.id) {
    if (c.st === 'done') { b.reply(resultSummary(p, c)); return; }
    b.reply(challengeCard(p, c, now, 'b'));
    return;
  }
  if (c.b) {
    b.reply(zh ? '挑战 BC-' + code + ' 已经有对手了。点 ⚔ 挑战好友 新建一个吧。' : 'Challenge BC-' + code + ' already has an opponent. Tap ⚔ Challenge friend to make your own.');
    return;
  }
  if (now - c.t0 >= CHALLENGE_TTL) {
    b.reply(zh ? '挑战 BC-' + code + ' 已过期。请好友重新发起一个。' : 'Challenge BC-' + code + ' has expired. Ask your friend to create a new one.');
    return;
  }
  c.b = p.id; c.bn = p.n; c.st = 'joined'; c.t1 = now;
  b.kv.put('c/' + code, JSON.stringify(c));
  b.reply(challengeCard(p, c, now, 'b'));
  const aLang = await langOf(b, c.a);
  const az = aLang === 'zh';
  b.push(c.a, buildCard({
    title: az ? '⚔ ' + p.n + ' 接受了你的挑战' : '⚔ ' + p.n + ' joined your challenge',
    text: az
      ? '挑战 BC-' + code + '：你们都对战电脑 ' + fighterName(c.opp, 'zh') + '。点下面开始，打完把结果码发给我。'
      : 'Challenge BC-' + code + ': you both fight the CPU ' + fighterName(c.opp, 'en') + '. Tap below to play, then send me your result code.',
    buttons: [[{ label: az ? '▶ 开始挑战' : '▶ Play challenge', url: challengeUrl(code, c.opp, c.seed, p.n) }]],
  }));
}

async function langOf(b, uid) {
  const p = parseJson(await b.kv.get('u/' + uid));
  return p && p.lang === 'en' ? 'en' : 'zh';
}

async function cancelChallenges(b, p, now, code) {
  const zh = p.lang === 'zh';
  const open = await openChallengesOf(b, p.id, now);
  const list = code ? open.filter((c) => c.code === code) : open;
  if (!list.length) { b.reply(zh ? '没有等待中的挑战可以取消。' : 'You have no open challenge to cancel.'); return; }
  for (const c of list) b.kv.delete('c/' + c.code);
  b.reply(zh ? '已取消 ' + list.length + ' 个挑战。' : 'Cancelled ' + list.length + ' challenge(s).');
}

function resultSummary(p, c) {
  const zh = p.lang === 'zh';
  const meA = c.a === p.id;
  const me = meA ? c.ra : c.rb, other = meA ? c.rb : c.ra;
  const otherName = meA ? c.bn : c.an;
  const line = (r) => (r ? (r.w ? (zh ? '胜 ' : 'won ') : (zh ? '负 ' : 'lost ')) + r.m + '-' + r.o + ' (' + fighterName(r.f, p.lang) + ')' : (zh ? '未提交' : 'no report'));
  let verdict;
  if (c.res === 'draw') verdict = zh ? '平局' : 'Draw';
  else if (!c.res) verdict = zh ? '等待对方提交结果' : 'waiting for the other result';
  else verdict = (c.res === p.id) ? (zh ? '你赢了！' : 'You won!') : (zh ? otherName + ' 获胜' : otherName + ' won');
  return buildCard({
    title: (zh ? '挑战 BC-' : 'Challenge BC-') + c.code + (zh ? ' · 结果' : ' · result'),
    fields: [
      [zh ? '你' : 'You', line(me)],
      [clean(otherName, 20) || (zh ? '对手' : 'Opponent'), line(other)],
      [zh ? '结果' : 'Verdict', verdict + (c.res ? (zh ? ' · 友谊赛（双方自报）' : ' · friendly (self-reported)') : '')],
    ],
    buttons: [[{ label: L[p.lang].rematchWith(clean(otherName, 10)), data: 'ch:vs:' + (meA ? c.b : c.a) }, { label: L[p.lang].lobby, data: 'nav:home' }]],
  });
}

async function settle(b, c, now) {
  const ra = c.ra, rb = c.rb;
  const sa = score(ra), sb = score(rb);
  const a = parseJson(await b.kv.get('u/' + c.a)) || { id: c.a, n: c.an, lang: 'en', e: 1000, w: 0, l: 0, d: 0, s: 0, bs: 0, rv: {} };
  const bp = parseJson(await b.kv.get('u/' + c.b)) || { id: c.b, n: c.bn, lang: 'en', e: 1000, w: 0, l: 0, d: 0, s: 0, bs: 0, rv: {} };
  a.n = c.an || a.n; bp.n = c.bn || bp.n;
  let outcomeA; // 'w' | 'l' | 'd'
  if (sa > sb) outcomeA = 'w'; else if (sb > sa) outcomeA = 'l'; else outcomeA = 'd';
  const outcomeB = outcomeA === 'w' ? 'l' : outcomeA === 'l' ? 'w' : 'd';
  const scoreA = outcomeA === 'w' ? 1 : outcomeA === 'd' ? 0.5 : 0;
  const da = eloDelta(a.e, bp.e, scoreA);
  a.e += da; bp.e -= da;
  if (outcomeA === 'w') { a.w++; bp.l++; a.s = (a.s || 0) + 1; bp.s = 0; }
  else if (outcomeA === 'l') { a.l++; bp.w++; bp.s = (bp.s || 0) + 1; a.s = 0; }
  else { a.d++; bp.d++; }
  a.bs = Math.max(a.bs || 0, a.s || 0); bp.bs = Math.max(bp.bs || 0, bp.s || 0);
  recordRival(a, bp.id, bp.n, outcomeA);
  recordRival(bp, a.id, a.n, outcomeB);
  saveUser(b, a); saveUser(b, bp);
  await updateTop(b, a); await updateTop(b, bp);
  c.st = 'done'; c.res = outcomeA === 'w' ? a.id : outcomeA === 'l' ? bp.id : 'draw'; c.t2 = now;
  c.ea = a.e; c.eb = bp.e;
  b.kv.put('c/' + c.code, JSON.stringify(c));
  return { a, b: bp, outcomeA };
}

function outcomePush(lang, c, viewerId, winnerProfile, loserProfile, draw) {
  const zh = lang === 'zh';
  const viewerWon = c.res === viewerId;
  const other = viewerId === c.a ? c.bn : c.an;
  const otherId = viewerId === c.a ? c.b : c.a;
  let title, text;
  if (draw) {
    title = zh ? '🤝 挑战 BC-' + c.code + ' 平局' : '🤝 Challenge BC-' + c.code + ' is a draw';
    text = zh ? '你和 ' + other + ' 成绩相同。要不要再战一场？' : 'You and ' + other + ' got the same result. Rematch?';
  } else if (viewerWon) {
    title = zh ? '🏆 你赢了 ' + other + '！' : '🏆 You beat ' + other + '!';
    text = zh ? '挑战 BC-' + c.code + ' 结束。你的评分现在是 ' + (viewerId === c.a ? c.ea : c.eb) + '。' : 'Challenge BC-' + c.code + ' is settled. Your rating is now ' + (viewerId === c.a ? c.ea : c.eb) + '.';
  } else {
    const wf = winnerProfile && winnerProfile.f ? fighterName(winnerProfile.f, lang) : '';
    title = zh ? '⚔ ' + other + ' 用 ' + wf + ' 打败了你' : '⚔ ' + other + ' beat you with ' + wf;
    text = zh ? '挑战 BC-' + c.code + ' 结束。点「再战」发起复仇！' : 'Challenge BC-' + c.code + ' is settled. Tap Rematch for revenge!';
  }
  return buildCard({
    title,
    text: text + (zh ? '\n（友谊赛：结果由双方自报）' : '\n(Friendly match: results are self-reported)'),
    buttons: [[
      { label: L[lang].rematchWith(clean(other, 10)), data: 'ch:vs:' + otherId },
      { label: L[lang].rank, data: 'nav:rank' },
    ]],
  });
}

async function reportResult(b, p, r, now) {
  const zh = p.lang === 'zh';
  if (r.daily) return reportDaily(b, p, r, now);
  const c = parseJson(await b.kv.get('c/' + r.key));
  if (!c || c.st === 'cancelled') {
    b.reply(zh ? '结果码里的挑战 BC-' + r.key + ' 不存在或已取消。' : 'Challenge BC-' + r.key + ' from that result code does not exist or was cancelled.');
    return;
  }
  const isA = c.a === p.id, isB = c.b === p.id;
  if (!isA && !isB) {
    b.reply(zh ? '这个结果码属于别人的挑战 BC-' + r.key + '。' : 'That result code belongs to someone else\'s challenge (BC-' + r.key + ').');
    return;
  }
  if (!c.b) {
    b.reply(zh ? '还没有好友加入挑战 BC-' + r.key + '。先把挑战码 BC-' + r.key + ' 发给好友。' : 'No friend has joined challenge BC-' + r.key + ' yet. Send the code BC-' + r.key + ' to a friend first.');
    return;
  }
  if (c.st === 'done') { b.reply(resultSummary(p, c)); return; }
  const mine = isA ? c.ra : c.rb;
  if (mine) {
    b.reply(zh ? '你已经提交过这场的结果了。' : 'You already reported your result for this challenge.');
    b.reply(resultSummary(p, c));
    return;
  }
  if (now - c.t0 >= REPORT_GRACE) {
    b.reply(zh ? '这场挑战太久了，已经关闭。' : 'This challenge is too old and has been closed.');
    return;
  }
  const rep = { w: r.win ? 1 : 0, m: r.my, o: r.opp, f: r.fighter, at: now };
  if (isA) c.ra = rep; else c.rb = rep;
  const otherId = isA ? c.b : c.a;
  const otherName = isA ? c.bn : c.an;

  if (c.ra && c.rb) {
    const { a, b: bp, outcomeA } = await settle(b, c, now);
    b.reply(resultSummary(p, c));
    const oLang = await langOf(b, otherId);
    const winnerRep = outcomeA === 'w' ? c.ra : c.rb;
    b.push(otherId, outcomePush(oLang, c, otherId, winnerRep, null, outcomeA === 'd'));
    return;
  }
  b.kv.put('c/' + c.code, JSON.stringify(c));
  b.reply(buildCard({
    title: zh ? '✅ 已记录你的结果' : '✅ Your result is recorded',
    text: zh
      ? '挑战 BC-' + c.code + '：你' + (rep.w ? '战胜' : '输给') + '了电脑 ' + fighterName(c.opp, 'zh') + '，比分 ' + rep.m + '-' + rep.o + '，使用 ' + fighterName(rep.f, 'zh') + '。等 ' + otherName + ' 提交结果后，我会通知你们俩。'
      : 'Challenge BC-' + c.code + ': you ' + (rep.w ? 'beat' : 'lost to') + ' the CPU ' + fighterName(c.opp, 'en') + ' ' + rep.m + '-' + rep.o + ' with ' + fighterName(rep.f, 'en') + '. When ' + otherName + ' reports, I will tell you both the outcome.',
    buttons: [[{ label: L[p.lang].lobby, data: 'nav:home' }]],
  }));
  const oLang = await langOf(b, otherId);
  const oz = oLang === 'zh';
  b.push(otherId, buildCard({
    title: oz ? '⚔ ' + p.n + ' 已完成挑战 BC-' + c.code : '⚔ ' + p.n + ' finished challenge BC-' + c.code,
    text: oz ? '轮到你了！打开挑战，打完把结果码发给我。' : 'Your turn! Play the challenge, then send me your result code.',
    buttons: [[{ label: oz ? '▶ 开始挑战' : '▶ Play challenge', url: challengeUrl(c.code, c.opp, c.seed, p.n) }]],
  }));
}

async function reportDaily(b, p, r, now) {
  const zh = p.lang === 'zh';
  const day = dayFromDailyKey(r.key);
  const today = todayKey(now);
  const yesterday = todayKey(now - 24 * 3600 * 1000);
  if (day !== today && day !== yesterday) {
    b.reply(zh ? '这是 ' + day + ' 的每日挑战结果，已经过期。今天的每日挑战请点 📅 每日挑战。' : 'That result is for the daily fight of ' + day + ', which is closed. For today, tap 📅 Daily fight.');
    return;
  }
  if (p.dy && p.dy.day === day) {
    b.reply(zh ? '你已经提交过 ' + day + ' 的每日挑战了。' : 'You already reported the daily fight for ' + day + '.');
    await showDaily(b, p, now);
    return;
  }
  const rep = { w: r.win ? 1 : 0, m: r.my, o: r.opp, f: r.fighter };
  p.dy = { day, ...rep };
  saveUser(b, p);
  await saveDailyEntry(b, day, p, rep, now);
  const list = await loadDaily(b, day);
  const pos = list.findIndex((x) => x.id === p.id);
  b.reply(buildCard({
    title: zh ? '📅 每日挑战 ' + day + ' 已记录' : '📅 Daily fight ' + day + ' recorded',
    text: (zh
      ? '你' + (rep.w ? '战胜' : '输给') + '了今日对手 ' + fighterName(setupFor(r.key).opp, 'zh') + '，比分 ' + rep.m + '-' + rep.o + '，使用 ' + fighterName(rep.f, 'zh') + '。'
      : 'You ' + (rep.w ? 'beat' : 'lost to') + ' today\'s opponent ' + fighterName(setupFor(r.key).opp, 'en') + ' ' + rep.m + '-' + rep.o + ' with ' + fighterName(rep.f, 'en') + '.') +
      (pos >= 0 ? (zh ? '\n今日排名：第 ' + (pos + 1) + ' 名' : '\nToday\'s rank: #' + (pos + 1)) : (zh ? '\n今日排行榜已满，只记录前 ' + TOP_N + ' 名。' : '\nToday\'s board is full (top ' + TOP_N + ').')),
    buttons: [[{ label: L[p.lang].rank, data: 'nav:rank' }, { label: L[p.lang].challenge, data: 'ch:new' }, { label: L[p.lang].lobby, data: 'nav:home' }]],
  }));
}

// ---------------------------------------------------------------- views

async function showRank(b, p, now) {
  const zh = p.lang === 'zh';
  const day = todayKey(now);
  const [top, daily] = [parseJson(await b.kv.get('lb/top'), []), await loadDaily(b, day)];
  const medals = ['🥇', '🥈', '🥉'];
  const lines = [zh ? '🏆 总排行（ELO）' : '🏆 Overall ranking (ELO)'];
  if (!top.length) lines.push(zh ? '还没有比赛记录。' : 'No matches yet.');
  top.slice(0, 10).forEach((x, i) => lines.push((medals[i] || (i + 1) + '.') + ' ' + x.n + ' — ' + x.e + ' (' + x.w + (zh ? '胜' : 'W') + ' ' + x.l + (zh ? '负' : 'L') + ')'));
  lines.push('', zh ? '📅 今日每日挑战 ' + day : '📅 Daily fight ' + day);
  if (!daily.length) lines.push(zh ? '今天还没有人提交。' : 'No results yet today.');
  daily.slice(0, 10).forEach((x, i) => lines.push((medals[i] || (i + 1) + '.') + ' ' + x.n + ' — ' + (x.w ? (zh ? '胜 ' : 'won ') : (zh ? '负 ' : 'lost ')) + x.m + '-' + x.o + ' · ' + fighterName(x.f, p.lang)));
  const rival = topRival(p);
  if (rival) lines.push('', (zh ? '🔥 宿敌：' : '🔥 Top rival: ') + rival.n + ' (' + rival.w + '-' + rival.l + (rival.d ? '-' + rival.d : '') + ')');
  b.reply(buildCard({
    title: zh ? '🏆 BLADE CIRCUIT 排行榜' : '🏆 BLADE CIRCUIT rankings',
    text: lines.join('\n'),
    buttons: [[{ label: L[p.lang].challenge, data: 'ch:new' }, { label: L[p.lang].daily, data: 'nav:daily' }, { label: L[p.lang].lobby, data: 'nav:home' }]],
  }));
}

async function showDaily(b, p, now) {
  const zh = p.lang === 'zh';
  const day = todayKey(now);
  const key = dailyKey(day);
  const ds = setupFor(key);
  const d = p.dy && p.dy.day === day ? p.dy : null;
  const list = await loadDaily(b, day);
  const pos = list.findIndex((x) => x.id === p.id);
  b.reply(buildCard({
    title: (zh ? '📅 每日挑战 ' : '📅 Daily fight ') + day,
    text: zh
      ? '今天所有人都对战同一个电脑对手：' + fighterName(ds.opp, 'zh') + '。点下面开始，打完把结果码发给我。每天 00:00（北京时间）更换对手。'
      : 'Everyone faces the same CPU opponent today: ' + fighterName(ds.opp, 'en') + '. Tap below to play, then send me the result code. The opponent changes at 00:00 (UTC+8).',
    fields: [
      [zh ? '今日对手' : 'Opponent', fighterName(ds.opp, p.lang)],
      [zh ? '你的成绩' : 'Your result', d ? (d.w ? (zh ? '胜 ' : 'won ') : (zh ? '负 ' : 'lost ')) + d.m + '-' + d.o + (pos >= 0 ? (zh ? ' · 第 ' + (pos + 1) + ' 名' : ' · rank #' + (pos + 1)) : '') : (zh ? '未挑战' : 'not played')],
      [zh ? '参与人数' : 'Players today', String(list.length)],
    ],
    buttons: [
      [{ label: zh ? '▶ 开始每日挑战' : '▶ Play daily fight', url: dailyUrl(day, ds.opp, ds.seed) }],
      [{ label: L[p.lang].rank, data: 'nav:rank' }, { label: L[p.lang].lobby, data: 'nav:home' }],
    ],
  }));
}

function showProfile(b, p) {
  const zh = p.lang === 'zh';
  const rival = topRival(p);
  b.reply(buildCard({
    title: (zh ? '📊 ' : '📊 ') + p.n,
    fields: [
      [zh ? '段位' : 'Rank', rankTitle(p.e, p.lang)],
      [zh ? '评分' : 'Rating', p.e + ' ELO'],
      [zh ? '战绩' : 'Record', p.w + (zh ? '胜 ' : 'W ') + p.l + (zh ? '负 ' : 'L ') + p.d + (zh ? '平' : 'D')],
      [zh ? '连胜' : 'Streak', '🔥 ' + (p.s || 0) + (zh ? ' · 最高 ' : ' · best ') + (p.bs || 0)],
      [zh ? '宿敌' : 'Top rival', rival ? rival.n + ' (' + rival.w + '-' + rival.l + ')' : (zh ? '暂无' : 'none yet')],
    ],
    buttons: [[{ label: L[p.lang].challenge, data: 'ch:new' }, { label: L[p.lang].lobby, data: 'nav:home' }]],
  }));
}

async function showMine(b, p, now) {
  const zh = p.lang === 'zh';
  const rows = (await listAll(b, 'c/')).map((r) => parseJson(r.value)).filter((c) => c && (c.a === p.id || c.b === p.id) && c.st !== 'cancelled');
  rows.sort((x, y) => (y.t0 || 0) - (x.t0 || 0));
  if (!rows.length) { b.reply(zh ? '你还没有挑战。点 ⚔ 挑战好友 开始。' : 'You have no challenges yet. Tap ⚔ Challenge friend to start.'); return; }
  const lines = rows.slice(0, 8).map((c) => {
    const other = c.a === p.id ? (c.bn || (zh ? '等待好友' : 'waiting')) : c.an;
    let st;
    if (c.st === 'done') st = c.res === 'draw' ? (zh ? '平局' : 'draw') : c.res === p.id ? (zh ? '胜' : 'won') : (zh ? '负' : 'lost');
    else if (!c.b) st = (zh ? '等待好友 · 发送 BC-' : 'waiting · send BC-') + c.code;
    else st = (c.a === p.id ? c.ra : c.rb) ? (zh ? '等对方结果' : 'waiting for their result') : (zh ? '待你提交结果' : 'play & report');
    return 'BC-' + c.code + ' · ' + other + ' · ' + st;
  });
  b.reply(buildCard({ title: zh ? '⚔ 我的挑战' : '⚔ My challenges', text: lines.join('\n'), buttons: [[{ label: L[p.lang].lobby, data: 'nav:home' }]] }));
}

function showHelp(b, p, now) {
  const zh = p.lang === 'zh';
  const day = todayKey(now);
  const ds = setupFor(dailyKey(day));
  const text = zh
    ? [
      '怎么玩：',
      '1. ⚔ 挑战好友（或发送「挑战」）→ 得到挑战码，例如 BC-7K4M，发给好友。',
      '2. 好友添加本服务号，发送挑战码加入。双方点 ▶ 开始挑战，打开同一个对局。',
      '3. 游戏里选你的角色，对战指定的电脑对手。结束后复制结果码，例如 BC-7K4M-W21-STEEL-XXX，发给我。',
      '4. 双方都提交后，我会判定胜负、更新排行榜，并通知对方。',
      '',
      '📅 每日挑战：每天同一个电脑对手，比谁成绩更好。',
      '🏆 排行：发送「排行」。我的挑战：发送「我的」。',
      '取消等待中的挑战：发送「取消」。切换语言：发送「语言」。',
      '',
      '游戏操作：方向键移动 / ↑跳 / ↓防，J 轻击，K 重击，L 特技，U 或空格 超必杀。',
      '说明：结果由玩家自报，属于友谊赛，请公平对战。',
      '',
      'English: challenge · join BC-XXXX · rank · daily · help · send your result code after playing.',
    ].join('\n')
    : [
      'How to play:',
      '1. ⚔ Challenge friend (or send "challenge") → you get a code like BC-7K4M. Send it to a friend.',
      '2. Your friend adds this Service Account and sends the code to join. Both tap ▶ Play challenge to open the same fight.',
      '3. In the game, pick your fighter and beat the assigned CPU opponent. Copy the result code at the end, like BC-7K4M-W21-STEEL-XXX, and send it to me.',
      '4. When both players have reported, I decide the winner, update the rankings and tell the other player.',
      '',
      '📅 Daily fight: the same CPU opponent for everyone each day.',
      '🏆 Rankings: send "rank". My challenges: send "mine".',
      'Cancel open challenges: send "cancel". Switch language: send "lang".',
      '',
      'Game controls: Arrows move / ↑ jump / ↓ block, J light, K heavy, L special, U or Space super.',
      'Note: results are self-reported friendly matches, so please play fair.',
      '',
      '中文：挑战 · 发送 BC-XXXX 加入 · 排行 · 每日 · 帮助 · 打完发送结果码。',
    ].join('\n');
  b.reply(buildCard({
    title: zh ? '❓ BLADE CIRCUIT 帮助' : '❓ BLADE CIRCUIT help',
    text,
    buttons: [[{ label: L[p.lang].play, url: GAME_URL }, { label: L[p.lang].daily, url: dailyUrl(day, ds.opp, ds.seed) }], [{ label: L[p.lang].challenge, data: 'ch:new' }, { label: L[p.lang].lobby, data: 'nav:home' }]],
  }));
}

// ---------------------------------------------------------------- routing

const CMD = {
  home: ['menu', 'home', 'start', 'lobby', 'hi', 'hello', '菜单', '大厅', '开始', '你好'],
  help: ['help', '/help', '帮助', '怎么玩', '?'],
  challenge: ['challenge', 'duel', 'fight', 'new', '挑战', '挑战好友', '对战'],
  rank: ['rank', 'ranking', 'rankings', 'leaderboard', 'top', '排行', '排行榜', '排名'],
  daily: ['daily', 'daily fight', '每日', '每日挑战'],
  mine: ['mine', 'my', 'status', '我的', '我的挑战', '战绩'],
  cancel: ['cancel', '取消'],
  lang: ['lang', 'language', '语言', '中文', 'english'],
};

function command(text) {
  const s = text.toLowerCase().replace(/^[\/!！]/, '').trim();
  for (const [k, list] of Object.entries(CMD)) if (list.includes(s)) return k;
  return null;
}

async function route(b, p, action, now) {
  if (action === 'nav:home') return b.reply(lobbyCard(p, now, false));
  if (action === 'nav:help' || action === 'help') return showHelp(b, p, now);
  if (action === 'nav:rank' || action === 'rank') return showRank(b, p, now);
  if (action === 'nav:daily' || action === 'daily') return showDaily(b, p, now);
  if (action === 'nav:mine' || action === 'mine') return showMine(b, p, now);
  if (action === 'ch:new' || action === 'challenge') return createChallenge(b, p, now);
  if (action.startsWith('ch:cancel:')) return cancelChallenges(b, p, now, action.slice(10).toUpperCase());
  if (action === 'cancel') return cancelChallenges(b, p, now);
  if (action.startsWith('ch:vs:')) return createChallenge(b, p, now, action.slice(6));
  if (action.startsWith('join:')) return joinChallenge(b, p, action.slice(5).toUpperCase(), now);
  if (action === 'set:lang' || action === 'lang') {
    p.lang = p.lang === 'zh' ? 'en' : 'zh';
    saveUser(b, p);
    return b.reply(lobbyCard(p, now, false));
  }
  if (action === 'home') return b.reply(lobbyCard(p, now, false));
  return null;
}

async function handleText(b, user, text, now) {
  const raw = String(text || '').trim().slice(0, 500);
  const p = await getUser(b, user, now, raw);
  saveUser(b, p);
  if (!raw) return b.reply(lobbyCard(p, now, false));

  if (looksLikeResultCode(raw) || /^BC-/i.test(raw) && /-[WL]\d\d-/i.test(raw)) {
    const r = parseResultCode(raw);
    if (!r) {
      const zh = p.lang === 'zh';
      b.reply(zh ? '结果码格式不对。请从游戏结束画面完整复制，例如 BC-7K4M-W21-STEEL-XXX。' : 'That result code is not valid. Copy it exactly from the game\'s end screen, like BC-7K4M-W21-STEEL-XXX.');
      return;
    }
    if (r.error) {
      const zh = p.lang === 'zh';
      b.reply(zh ? '结果码校验失败，可能复制错了。请回到游戏结束画面重新复制。' : 'That result code failed its check, maybe a typo. Copy it again from the game\'s end screen.');
      return;
    }
    return reportResult(b, p, r, now);
  }

  const cmd = command(raw);
  if (cmd) { await route(b, p, cmd, now); return; }

  const code = parseChallengeCode(raw);
  if (code) return joinChallenge(b, p, code, now);

  const zh = p.lang === 'zh';
  b.reply(buildCard({
    title: zh ? '没看懂这句话' : 'I did not understand that',
    text: zh
      ? '可以发送：挑战 · 好友的挑战码（如 BC-7K4M）· 游戏结果码 · 排行 · 每日 · 帮助'
      : 'Try: challenge · a friend\'s code (like BC-7K4M) · your result code from the game · rank · daily · help',
    buttons: lobbyButtons(p, now),
  }));
}

// ---------------------------------------------------------------- schedule / cleanup

async function cleanup(b, now) {
  const last = Number(await b.kv.get('meta/clean')) || 0;
  if (now - last < 3600 * 1000) return;
  b.kv.put('meta/clean', String(now));
  for (const { key, value } of await listAll(b, 'c/')) {
    const c = parseJson(value);
    if (!c) { b.kv.delete(key); continue; }
    const age = now - (c.t0 || 0);
    if (c.st === 'done' ? age > REPORT_GRACE : age > CHALLENGE_TTL + (c.b ? REPORT_GRACE : 0)) b.kv.delete(key);
  }
  const cutoff = todayKey(now - DAILY_KEEP_DAYS * 24 * 3600 * 1000);
  for (const { key } of await listAll(b, 'dl/')) {
    if (key.slice(3) < cutoff) b.kv.delete(key);
  }
}

export default {
  async onFriend(b, { user, now }) {
    const p = await getUser(b, user, now);
    saveUser(b, p);
    b.reply(lobbyCard(p, now, true));
  },

  async onText(b, { user, text, now }) {
    await handleText(b, user, text, now);
  },

  async onButton(b, { user, data, text, now }) {
    const p = await getUser(b, user, now);
    saveUser(b, p);
    const d = typeof data === 'string' ? data.slice(0, 256) : '';
    const handled = await route(b, p, d, now);
    if (handled === null) {
      // Unknown or tampered data: fall back to treating the button label as typed text.
      if (text) await handleText(b, user, text, now);
      else b.reply(lobbyCard(p, now, false));
    }
  },

  async onSchedule(b, { now }) {
    await cleanup(b, now);
  },
};

export const _internal = { FIGHTERS };
