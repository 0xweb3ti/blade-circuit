// BLADE CIRCUIT · 像素格斗 — TapeTape Service Account (runtime 1)
// Spec: https://service.tapetape.org/docs
//
// The bot is the social lobby: friend challenges (short codes + Play links),
// weekly community Boss Raid (shared HP bar + contributors + boss defeat celebration),
// weekly Season leaderboard + Champion crown, Daily Fight, Daily Streak & Missions,
// ELO, rivalries, and gentle result pushes. Every button action also works as typed text.

import { buildCard } from './lib/card.js';
import {
  CODE_ALPHABET,
  FIGHTERS,
  GAME_URL,
  RAID_MAX_HP,
  challengeUrl,
  dailyKey,
  dailyUrl,
  dayFromDailyKey,
  fighterName,
  hpBar,
  looksLikeRaidCode,
  looksLikeResultCode,
  parseChallengeCode,
  parseRaidCode,
  parseResultCode,
  prevWeekKey,
  raidSetupFor,
  raidUrl,
  setupFor,
  todayKey,
  weekKey,
} from './lib/shared.js';

const CHALLENGE_TTL = 48 * 3600 * 1000; // open challenges expire after 48 h
const REPORT_GRACE = 7 * 24 * 3600 * 1000; // finished challenges kept 7 days (for disputes / rematch info)
const MAX_OPEN_PER_USER = 3;
const MAX_RIVALS = 8;
const TOP_N = 50;
const DAILY_KEEP_DAYS = 7;
const RAID_DAILY_CAP = 3;
const RAID_CELEB_PUSH_CAP = 15; // gentle cap on boss-defeat pushes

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
  return (rep.w ? 100 : 0) + (rep.w ? 2 - rep.o : rep.m);
}

function badgeLabels(bd, lang) {
  if (!Array.isArray(bd) || !bd.length) return '';
  const zh = lang === 'zh';
  const map = {
    slayer: zh ? '🐉屠龙勇者' : '🐉Boss Slayer',
    champ: zh ? '👑赛季霸主' : '👑Season Champ',
  };
  return bd.map((k) => map[k]).filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------- storage & migration

function migrateUser(p, now) {
  if (!p || typeof p !== 'object') return p;
  if (typeof p.e !== 'number') p.e = 1000;
  if (typeof p.w !== 'number') p.w = 0;
  if (typeof p.l !== 'number') p.l = 0;
  if (typeof p.d !== 'number') p.d = 0;
  if (typeof p.s !== 'number') p.s = 0;
  if (typeof p.bs !== 'number') p.bs = 0;
  if (!p.rv || typeof p.rv !== 'object') p.rv = {};
  if (p.lang !== 'en' && p.lang !== 'zh') p.lang = 'zh';
  // v2 fields (migrated lazily from v1 records)
  if (typeof p.ds !== 'number') p.ds = 0;
  if (typeof p.bds !== 'number') p.bds = 0;
  if (typeof p.dd !== 'string') p.dd = '';
  if (typeof p.swk !== 'string') p.swk = '';
  if (typeof p.sp !== 'number') p.sp = 0;
  if (typeof p.rd !== 'number') p.rd = 0;
  if (!Array.isArray(p.bd)) p.bd = [];
  if (p.ms === undefined) p.ms = null;
  if (now) p.t = now;
  return p;
}

async function getUser(b, user, now) {
  const raw = parseJson(await b.kv.get('u/' + user.id));
  if (raw) {
    const p = migrateUser(raw, now);
    if (user.name) p.n = safeName(user, p.lang);
    return p;
  }
  const lang = detectLang(user);
  return migrateUser({
    id: user.id, n: safeName(user, lang), lang,
    e: 1000, w: 0, l: 0, d: 0, s: 0, bs: 0, rv: {}, dy: null, t: now,
  }, now);
}

function saveUser(b, p) {
  const rv = Object.entries(p.rv || {});
  if (rv.length > MAX_RIVALS) {
    rv.sort((x, y) => (y[1].w + y[1].l + y[1].d) - (x[1].w + x[1].l + x[1].d));
    p.rv = Object.fromEntries(rv.slice(0, MAX_RIVALS));
  }
  if (Array.isArray(p.bd) && p.bd.length > 8) p.bd = p.bd.slice(0, 8);
  b.kv.put('u/' + p.id, JSON.stringify(p));
}

function grantBadge(p, badge) {
  if (!Array.isArray(p.bd)) p.bd = [];
  if (!p.bd.includes(badge)) p.bd.push(badge);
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

// ---------------------------------------------------------------- season & missions

async function addSeasonPoints(b, p, pts, now) {
  const wk = weekKey(now);
  if (p.swk !== wk) { p.swk = wk; p.sp = 0; }
  p.sp += pts;
  const key = 'lb/s/' + wk;
  const list = parseJson(await b.kv.get(key), []);
  const entry = { id: p.id, n: p.n, sp: p.sp };
  const i = list.findIndex((x) => x.id === p.id);
  if (i >= 0) list[i] = entry; else list.push(entry);
  list.sort((x, y) => y.sp - x.sp);
  b.kv.put(key, JSON.stringify(list.slice(0, TOP_N)));
}

function getMissions(p, day) {
  if (!p.ms || p.ms.day !== day) {
    p.ms = { day, daily: 0, raid: 0, friend: 0, claimed: 0 };
  }
  return p.ms;
}

async function touchActivity(b, p, kind, now) {
  const today = todayKey(now);
  const yesterday = todayKey(now - 24 * 3600 * 1000);
  if (p.dd !== today) {
    p.ds = p.dd === yesterday ? (p.ds || 0) + 1 : 1;
    p.bds = Math.max(p.bds || 0, p.ds);
    p.dd = today;
  }
  const ms = getMissions(p, today);
  let bonus = 0;
  if (kind === 'daily' || kind === 'raid' || kind === 'friend') {
    ms[kind] = 1;
    if (ms.daily && ms.raid && ms.friend && !ms.claimed) {
      ms.claimed = 1;
      bonus = 25;
      await addSeasonPoints(b, p, bonus, now);
    }
  }
  return { streak: p.ds, missionBonus: bonus, ms };
}

async function rolloverSeason(b, now) {
  const prev = prevWeekKey(now);
  const last = parseJson(await b.kv.get('meta/lastSeason'));
  if (last && last.wk >= prev) return last;
  const list = parseJson(await b.kv.get('lb/s/' + prev), []);
  if (!list.length) return last;
  const champ = { wk: prev, id: list[0].id, n: list[0].n, sp: list[0].sp };
  b.kv.put('meta/lastSeason', JSON.stringify(champ));
  const rawU = parseJson(await b.kv.get('u/' + champ.id));
  if (rawU) {
    const u = migrateUser(rawU, now);
    grantBadge(u, 'champ');
    saveUser(b, u);
  }
  return champ;
}

// ---------------------------------------------------------------- daily & raid storage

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

async function loadRaid(b, wk) {
  const existing = parseJson(await b.kv.get('rd/' + wk));
  if (existing && existing.wk === wk) return existing;
  const s = raidSetupFor(wk);
  return {
    wk, opp: s.opp, seed: s.seed, maxHp: s.maxHp || RAID_MAX_HP, hp: s.maxHp || RAID_MAX_HP,
    dmg: 0, hits: 0, defeatedAt: 0, killer: '', killerName: '', players: {},
  };
}

function saveRaid(b, raid) {
  // Keep top 60 players so the single KV value stays compact (< 8 KB).
  const entries = Object.entries(raid.players || {});
  if (entries.length > 60) {
    entries.sort((x, y) => y[1].dmg - x[1].dmg);
    raid.players = Object.fromEntries(entries.slice(0, 60));
  }
  b.kv.put('rd/' + raid.wk, JSON.stringify(raid));
}

function raidTopPlayers(raid, limit = 5) {
  return Object.entries(raid.players || {})
    .map(([id, v]) => ({ id, ...v }))
    .sort((a, b) => b.dmg - a.dmg)
    .slice(0, limit);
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
    raid: '🐉 Boss Raid',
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
    raid: '🐉 世界Boss',
    rank: '🏆 排行榜',
    daily: '📅 每日挑战',
    help: '❓ 帮助',
    lobby: '🏠 大厅',
    lang: '🌐 English',
    my: '📊 战绩与任务',
    rematchWith: (n) => ('🔁 再战 ' + n).slice(0, 20),
    cancel: '✖ 取消',
  },
};

function lobbyButtons(p, now) {
  const t = L[p.lang];
  const day = todayKey(now);
  const ds = setupFor(dailyKey(day));
  return [
    [{ label: t.play, url: GAME_URL }, { label: t.raid, data: 'nav:raid' }],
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
  const wk = weekKey(now);
  const sp = p.swk === wk ? p.sp : 0;
  const text = zh
    ? 'TapeTape 里的社交像素格斗：好友挑战、全服合作打世界Boss、每周赛季排行、每日挑战与连击任务。\n' +
      '▶ 开始游戏 打开 BLADE CIRCUIT（27 位社区角色，手机横竖屏优化 + 战绩卡片分享）。\n' +
      '🐉 世界Boss 全服共享血条，提交伤害码一起推倒 Boss！\n' +
      '⚔ 挑战好友 生成挑战码，好友发给我即可加入。\n' +
      'English: tap ▶ Play, 🐉 Boss Raid, ⚔ Challenge friend, or type "help".'
    : 'Social pixel fighting inside TapeTape: friend challenges, community Boss Raid, weekly Season rankings, daily fights & missions.\n' +
      '▶ Play opens BLADE CIRCUIT (27 fighters, mobile touch controls & shareable victory cards).\n' +
      '🐉 Boss Raid: everyone chips down one shared weekly boss HP bar!\n' +
      '⚔ Challenge friend makes a code to send to a friend.\n' +
      '中文：点 ▶ 开始游戏、🐉 世界Boss、⚔ 挑战好友，或发送「帮助」。';
  return buildCard({
    title: welcome ? (zh ? '欢迎来到 BLADE CIRCUIT · 像素格斗！' : 'Welcome to BLADE CIRCUIT · 像素格斗!') : 'BLADE CIRCUIT · 像素格斗',
    text: welcome ? text : (zh ? '选择下面的按钮，或直接输入指令（世界boss / 挑战 / 排行 / 每日 / 战绩 / 帮助）。' : 'Pick a button, or type a command (boss / challenge / rank / daily / profile / help).'),
    fields: [
      [zh ? '评分' : 'Rating', p.e + ' ELO · ' + rankTitle(p.e, p.lang)],
      [zh ? '战绩 · 赛季' : 'Record · Season', p.w + (zh ? '胜 ' : 'W ') + p.l + (zh ? '负 ' : 'L ') + p.d + (zh ? '平' : 'D') + ' · ⚡' + sp + (zh ? '分' : 'pt')],
      [zh ? '今日挑战' : 'Daily fight', dailyStr + ' · vs ' + fighterName(ds.opp, p.lang)],
    ],
    buttons: lobbyButtons(p, now),
  });
}

// ---------------------------------------------------------------- challenges

const RESERVED_CODES = new Set(['HELP', 'RANK', 'BOSS', 'RAID', 'MENU', 'HOME', 'MINE', 'LANG', 'PLAY', 'JOIN']);
function randomCode() {
  for (let tries = 0; tries < 20; tries++) {
    const buf = new Uint32Array(4);
    crypto.getRandomValues(buf);
    let s = '';
    for (let i = 0; i < 4; i++) s += CODE_ALPHABET[buf[i] % CODE_ALPHABET.length];
    if (!RESERVED_CODES.has(s)) return s;
  }
  return '7K4M';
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
  const a = migrateUser(parseJson(await b.kv.get('u/' + c.a)) || { id: c.a, n: c.an, lang: 'en' }, now);
  const bp = migrateUser(parseJson(await b.kv.get('u/' + c.b)) || { id: c.b, n: c.bn, lang: 'en' }, now);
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
  await addSeasonPoints(b, a, outcomeA === 'w' ? 30 : outcomeA === 'd' ? 15 : 10, now);
  await addSeasonPoints(b, bp, outcomeB === 'w' ? 30 : outcomeB === 'd' ? 15 : 10, now);
  await touchActivity(b, a, 'friend', now);
  await touchActivity(b, bp, 'friend', now);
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
    const { outcomeA } = await settle(b, c, now);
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
  const spGain = rep.w ? 20 : 10;
  await addSeasonPoints(b, p, spGain, now);
  const act = await touchActivity(b, p, 'daily', now);
  saveUser(b, p);
  await saveDailyEntry(b, day, p, rep, now);
  const list = await loadDaily(b, day);
  const pos = list.findIndex((x) => x.id === p.id);
  const extra = (zh ? '\n⚡ 赛季积分 +' + spGain : '\n⚡ Season +' + spGain + 'pt') +
    (act.missionBonus ? (zh ? '（今日3项任务全清，额外 +' + act.missionBonus + '！）' : ' (All 3 daily missions done! +' + act.missionBonus + ' bonus!)') : '');
  b.reply(buildCard({
    title: zh ? '📅 每日挑战 ' + day + ' 已记录' : '📅 Daily fight ' + day + ' recorded',
    text: (zh
      ? '你' + (rep.w ? '战胜' : '输给') + '了今日对手 ' + fighterName(setupFor(r.key).opp, 'zh') + '，比分 ' + rep.m + '-' + rep.o + '，使用 ' + fighterName(rep.f, 'zh') + '。'
      : 'You ' + (rep.w ? 'beat' : 'lost to') + ' today\'s opponent ' + fighterName(setupFor(r.key).opp, 'en') + ' ' + rep.m + '-' + rep.o + ' with ' + fighterName(rep.f, 'en') + '.') +
      (pos >= 0 ? (zh ? '\n今日排名：第 ' + (pos + 1) + ' 名' : '\nToday\'s rank: #' + (pos + 1)) : (zh ? '\n今日排行榜已满，只记录前 ' + TOP_N + ' 名。' : '\nToday\'s board is full (top ' + TOP_N + ').')) +
      extra,
    buttons: [[{ label: L[p.lang].raid, data: 'nav:raid' }, { label: L[p.lang].rank, data: 'nav:rank' }, { label: L[p.lang].lobby, data: 'nav:home' }]],
  }));
}

// ---------------------------------------------------------------- weekly community Boss Raid

async function showRaid(b, p, now) {
  const zh = p.lang === 'zh';
  const wk = weekKey(now);
  const today = todayKey(now);
  const raid = await loadRaid(b, wk);
  const bossName = (zh ? '超频·' : 'OVERCLOCKED ') + fighterName(raid.opp, p.lang);
  const pct = Math.round((raid.hp / raid.maxHp) * 100);
  const bar = raid.hp > 0
    ? hpBar(raid.hp, raid.maxHp, 10) + ' ' + raid.hp + '/' + raid.maxHp + ' (' + pct + '%)'
    : (zh ? '💀 已击败！总输出 ' + raid.dmg + ' DMG' : '💀 DEFEATED! Total ' + raid.dmg + ' DMG');
  const me = raid.players[p.id];
  const todayRuns = me && me.lastDay === today ? (me.dayRuns || 0) : 0;
  const top = raidTopPlayers(raid, 5);
  const medals = ['🥇', '🥈', '🥉'];
  const lines = [
    zh
      ? '全服玩家共同讨伐本周世界Boss！每次 60 秒挑战后，把游戏里的团本伤害码发给我，伤害会累加到全服共享血条（每人每天最多提交 ' + RAID_DAILY_CAP + ' 次）。'
      : 'Everyone chips down one shared weekly Boss HP bar! Fight for 60s, then send me the Raid code from the game (up to ' + RAID_DAILY_CAP + ' runs per day).',
  ];
  if (raid.defeatedAt) {
    lines.push('', zh ? '🎉 本周 Boss 已被 ' + (raid.killerName || '勇士') + ' 击杀！现在仍可继续冲刺伤害榜。' : '🎉 Defeated by ' + (raid.killerName || 'a hero') + '! You can still deal overkill damage for the leaderboard.');
  }
  if (top.length) {
    lines.push('', zh ? '⚔ 本周伤害贡献榜' : '⚔ Top Raid Contributors');
    top.forEach((x, i) => lines.push((medals[i] || (i + 1) + '.') + ' ' + x.n + ' — ' + x.dmg + ' DMG (' + x.runs + (zh ? '次' : ' runs') + ')'));
  } else {
    lines.push('', zh ? '还没有人发起讨伐，抢占首刀吧！' : 'No damage dealt yet — strike the first blow!');
  }
  b.reply(buildCard({
    title: (zh ? '🐉 世界Boss · ' : '🐉 Boss Raid · ') + wk,
    text: lines.join('\n'),
    fields: [
      [zh ? '本周Boss' : 'Weekly Boss', bossName],
      [zh ? '全服血条' : 'Shared HP', bar],
      [zh ? '今日次数' : 'Today runs', todayRuns + ' / ' + RAID_DAILY_CAP + (me ? (zh ? ' · 你的累计 ' + me.dmg + ' DMG' : ' · Your total ' + me.dmg + ' DMG') : '')],
    ],
    buttons: [
      [{ label: zh ? '▶ 讨伐世界Boss' : '▶ Fight Boss Raid', url: raidUrl(wk, raid.opp, raid.seed) }],
      [{ label: L[p.lang].rank, data: 'nav:rank' }, { label: L[p.lang].lobby, data: 'nav:home' }],
    ],
  }));
}

async function reportRaid(b, p, r, now) {
  const zh = p.lang === 'zh';
  const wk = weekKey(now);
  if (r.week !== wk) {
    b.reply(zh ? '这是 ' + r.week + ' 的世界Boss伤害码，本周是 ' + wk + '。点 🐉 世界Boss 参与本周讨伐！' : 'That raid code is for ' + r.week + ', but the current week is ' + wk + '. Tap 🐉 Boss Raid to join this week!');
    return;
  }
  const today = todayKey(now);
  const raid = await loadRaid(b, wk);
  const prev = raid.players[p.id] || { n: p.n, dmg: 0, runs: 0, lastDay: '', dayRuns: 0 };
  const dayRuns = prev.lastDay === today ? (prev.dayRuns || 0) : 0;
  if (dayRuns >= RAID_DAILY_CAP) {
    b.reply(zh ? '你今天已经提交满 ' + RAID_DAILY_CAP + ' 次世界Boss伤害啦，明天再来继续输出！' : 'You already reached today\'s limit of ' + RAID_DAILY_CAP + ' Boss Raid runs. Come back tomorrow!');
    await showRaid(b, p, now);
    return;
  }

  const wasAlive = raid.hp > 0;
  raid.hp = Math.max(0, raid.hp - r.dmg);
  raid.dmg += r.dmg;
  raid.hits += 1;
  prev.n = p.n;
  prev.dmg += r.dmg;
  prev.runs += 1;
  prev.lastDay = today;
  prev.dayRuns = dayRuns + 1;
  raid.players[p.id] = prev;

  const killingBlow = wasAlive && raid.hp === 0;
  if (killingBlow) {
    raid.defeatedAt = now;
    raid.killer = p.id;
    raid.killerName = p.n;
    grantBadge(p, 'slayer');
  }
  saveRaid(b, raid);

  p.rd = (p.rd || 0) + r.dmg;
  const spGain = 15 + Math.min(20, Math.floor(r.dmg / 50)) + (killingBlow ? 40 : 0);
  await addSeasonPoints(b, p, spGain, now);
  const act = await touchActivity(b, p, 'raid', now);
  saveUser(b, p);

  const bossName = (zh ? '超频·' : 'OVERCLOCKED ') + fighterName(raid.opp, p.lang);
  const bar = raid.hp > 0
    ? hpBar(raid.hp, raid.maxHp, 10) + ' ' + raid.hp + '/' + raid.maxHp
    : (zh ? '💀 0/' + raid.maxHp + '（已击杀！）' : '💀 0/' + raid.maxHp + ' (DEFEATED!)');

  if (killingBlow) {
    b.reply(buildCard({
      title: zh ? '🎉 全服喜报！你终结了本周世界Boss！' : '🎉 BOSS DEFEATED! You landed the killing blow!',
      text: (zh
        ? '你使用 ' + fighterName(r.fighter, 'zh') + ' 打出 ' + r.dmg + ' 伤害，一举击倒了 ' + bossName + '！\n获得限定称号：🐉 屠龙勇者\n⚡ 赛季积分 +' + spGain
        : 'With ' + fighterName(r.fighter, 'en') + ', you dealt ' + r.dmg + ' DMG and finished ' + bossName + '!\nUnlocked badge: 🐉 Boss Slayer\n⚡ Season +' + spGain + 'pt') +
        (act.missionBonus ? (zh ? '（今日任务全清 +' + act.missionBonus + '）' : ' (Missions +' + act.missionBonus + ')') : ''),
      fields: [
        [zh ? '全服总输出' : 'Total Damage', raid.dmg + ' DMG · ' + raid.hits + (zh ? ' 次讨伐' : ' runs')],
        [zh ? '你的贡献' : 'Your total', prev.dmg + ' DMG'],
      ],
      buttons: [[{ label: L[p.lang].raid, data: 'nav:raid' }, { label: L[p.lang].rank, data: 'nav:rank' }, { label: L[p.lang].lobby, data: 'nav:home' }]],
    }));

    // Gentle one-time celebration push to up to RAID_CELEB_PUSH_CAP other contributors.
    const others = Object.keys(raid.players).filter((uid) => uid !== p.id).slice(0, RAID_CELEB_PUSH_CAP);
    for (const uid of others) {
      const ol = await langOf(b, uid);
      const oz = ol === 'zh';
      const oboss = (oz ? '超频·' : 'OVERCLOCKED ') + fighterName(raid.opp, ol);
      b.push(uid, buildCard({
        title: oz ? '🎉 全服世界Boss已被击杀！' : '🎉 Community Boss Defeated!',
        text: oz
          ? p.n + ' 完成了最后一击，推倒了本周Boss ' + oboss + '！感谢你的 ' + raid.players[uid].dmg + ' 点伤害贡献！'
          : p.n + ' landed the final blow on ' + oboss + '! Thanks for your ' + raid.players[uid].dmg + ' DMG contribution!',
        buttons: [[{ label: L[ol].raid, data: 'nav:raid' }, { label: L[ol].rank, data: 'nav:rank' }]],
      }));
    }
    return;
  }

  b.reply(buildCard({
    title: zh ? '🐉 世界Boss伤害已计入！' : '🐉 Raid Damage Recorded!',
    text: (zh
      ? '你使用 ' + fighterName(r.fighter, 'zh') + ' 对 ' + bossName + ' 造成了 ' + r.dmg + ' 点伤害！\n⚡ 赛季积分 +' + spGain
      : 'With ' + fighterName(r.fighter, 'en') + ', you dealt ' + r.dmg + ' DMG to ' + bossName + '!\n⚡ Season +' + spGain + 'pt') +
      (act.missionBonus ? (zh ? '（今日3项任务全清，额外 +' + act.missionBonus + '！）' : ' (All 3 daily missions done! +' + act.missionBonus + ' bonus!)') : ''),
    fields: [
      [zh ? '全服血条' : 'Shared HP', bar],
      [zh ? '你的累计' : 'Your total', prev.dmg + ' DMG · ' + (zh ? '今日 ' : 'today ') + prev.dayRuns + '/' + RAID_DAILY_CAP],
    ],
    buttons: [
      [{ label: zh ? '▶ 再打一轮Boss' : '▶ Raid again', url: raidUrl(wk, raid.opp, raid.seed) }],
      [{ label: L[p.lang].raid, data: 'nav:raid' }, { label: L[p.lang].rank, data: 'nav:rank' }, { label: L[p.lang].lobby, data: 'nav:home' }],
    ],
  }));
}

// ---------------------------------------------------------------- views

async function showRank(b, p, now) {
  const zh = p.lang === 'zh';
  const day = todayKey(now);
  const wk = weekKey(now);
  const [top, daily, season, lastChamp] = [
    parseJson(await b.kv.get('lb/top'), []),
    await loadDaily(b, day),
    parseJson(await b.kv.get('lb/s/' + wk), []),
    await rolloverSeason(b, now),
  ];
  const medals = ['🥇', '🥈', '🥉'];
  const lines = [zh ? '🏆 总排行（ELO）' : '🏆 Overall ranking (ELO)'];
  if (!top.length) lines.push(zh ? '还没有比赛记录。' : 'No matches yet.');
  top.slice(0, 6).forEach((x, i) => lines.push((medals[i] || (i + 1) + '.') + ' ' + x.n + ' — ' + x.e + ' (' + x.w + (zh ? '胜' : 'W') + ' ' + x.l + (zh ? '负' : 'L') + ')'));

  lines.push('', (zh ? '⚡ 本周赛季榜 ' : '⚡ Weekly Season ') + wk);
  if (!season.length) lines.push(zh ? '本周还没有积分记录（打好友赛/每日/世界Boss均可赚积分）。' : 'No season points yet (play friend, daily, or raid).');
  season.slice(0, 5).forEach((x, i) => lines.push((i === 0 ? '👑' : medals[i] || (i + 1) + '.') + ' ' + x.n + ' — ' + x.sp + (zh ? '分' : 'pt')));
  if (lastChamp) {
    lines.push((zh ? '🎖 上周赛季霸主（' + lastChamp.wk + '）：' : '🎖 Last Season Champ (' + lastChamp.wk + '): ') + lastChamp.n + ' (' + lastChamp.sp + (zh ? '分' : 'pt') + ')');
  }

  lines.push('', zh ? '📅 今日每日挑战 ' + day : '📅 Daily fight ' + day);
  if (!daily.length) lines.push(zh ? '今天还没有人提交。' : 'No results yet today.');
  daily.slice(0, 5).forEach((x, i) => lines.push((medals[i] || (i + 1) + '.') + ' ' + x.n + ' — ' + (x.w ? (zh ? '胜 ' : 'won ') : (zh ? '负 ' : 'lost ')) + x.m + '-' + x.o + ' · ' + fighterName(x.f, p.lang)));

  const rival = topRival(p);
  if (rival) lines.push('', (zh ? '🔥 宿敌：' : '🔥 Top rival: ') + rival.n + ' (' + rival.w + '-' + rival.l + (rival.d ? '-' + rival.d : '') + ')');
  b.reply(buildCard({
    title: zh ? '🏆 BLADE CIRCUIT 排行榜' : '🏆 BLADE CIRCUIT rankings',
    text: lines.join('\n'),
    buttons: [
      [{ label: L[p.lang].raid, data: 'nav:raid' }, { label: L[p.lang].daily, data: 'nav:daily' }],
      [{ label: L[p.lang].challenge, data: 'ch:new' }, { label: L[p.lang].lobby, data: 'nav:home' }],
    ],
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

function showProfile(b, p, now) {
  const zh = p.lang === 'zh';
  const rival = topRival(p);
  const today = todayKey(now);
  const wk = weekKey(now);
  const sp = p.swk === wk ? p.sp : 0;
  const ms = getMissions(p, today);
  const mDone = (ms.daily ? 1 : 0) + (ms.raid ? 1 : 0) + (ms.friend ? 1 : 0);
  const mStr = (ms.daily ? '✅' : '⬜') + (zh ? '每日 ' : 'Daily ') +
    (ms.raid ? '✅' : '⬜') + (zh ? '世界Boss ' : 'Raid ') +
    (ms.friend ? '✅' : '⬜') + (zh ? '好友赛' : 'Friend') + ' (' + mDone + '/3)';
  const badges = badgeLabels(p.bd, p.lang);
  const fields = [
    [zh ? '段位 · 评分' : 'Rank · ELO', rankTitle(p.e, p.lang) + ' · ' + p.e + ' ELO'],
    [zh ? '战绩 · 连胜' : 'Record · Streak', p.w + (zh ? '胜 ' : 'W ') + p.l + (zh ? '负 ' : 'L ') + p.d + (zh ? '平' : 'D') + ' · 🔥' + (p.s || 0) + '/' + (p.bs || 0)],
    [zh ? '本周赛季积分' : 'Season Points', '⚡ ' + sp + (zh ? ' 分（' + wk + '）' : ' pt (' + wk + ')')],
    [zh ? '每日活跃连击' : 'Daily Streak', '📅 ' + (p.ds || 0) + (zh ? ' 天（最高 ' + (p.bds || 0) + '）' : 'd (best ' + (p.bds || 0) + ')')],
    [zh ? '今日任务 (+25)' : 'Daily Missions', mStr],
    [zh ? '世界Boss总输出' : 'Total Raid DMG', '🐉 ' + (p.rd || 0) + ' DMG'],
    [zh ? '宿敌' : 'Top rival', rival ? rival.n + ' (' + rival.w + '-' + rival.l + ')' : (zh ? '暂无' : 'none yet')],
  ];
  if (badges) fields.push([zh ? '荣誉称号' : 'Badges', badges]);
  b.reply(buildCard({
    title: '📊 ' + p.n,
    fields,
    buttons: [
      [{ label: L[p.lang].raid, data: 'nav:raid' }, { label: L[p.lang].challenge, data: 'ch:new' }],
      [{ label: L[p.lang].rank, data: 'nav:rank' }, { label: L[p.lang].lobby, data: 'nav:home' }],
    ],
  }));
}

async function showMine(b, p, now) {
  const zh = p.lang === 'zh';
  const rows = (await listAll(b, 'c/')).map((r) => parseJson(r.value)).filter((c) => c && (c.a === p.id || c.b === p.id) && c.st !== 'cancelled');
  rows.sort((x, y) => (y.t0 || 0) - (x.t0 || 0));
  if (!rows.length) { b.reply(zh ? '你还没有挑战。点 ⚔ 挑战好友 开始。' : 'You have no challenges yet. Tap ⚔ Challenge friend to start.'); return; }
  const lines = rows.slice(0, 8).map((c) => {
    const other = c.a === p.id ? (c.bn || (zh ? '等待加入' : 'waiting')) : c.an;
    const st = c.st === 'done' ? (c.res === 'draw' ? (zh ? '平局' : 'draw') : c.res === p.id ? (zh ? '胜' : 'won') : (zh ? '负' : 'lost')) : (c.b ? (zh ? '进行中' : 'in progress') : (zh ? '待加入' : 'open'));
    return 'BC-' + c.code + ' · vs ' + other + ' · ' + st;
  });
  b.reply(buildCard({
    title: zh ? '📋 我的挑战' : '📋 My challenges',
    text: lines.join('\n'),
    buttons: [[{ label: L[p.lang].challenge, data: 'ch:new' }, { label: L[p.lang].my, data: 'nav:profile' }, { label: L[p.lang].lobby, data: 'nav:home' }]],
  }));
}

function showHelp(b, p) {
  const zh = p.lang === 'zh';
  b.reply(buildCard({
    title: zh ? '❓ BLADE CIRCUIT 帮助' : '❓ BLADE CIRCUIT help',
    text: zh
      ? '1. 点 ▶ 开始游戏 直接开打（手机横竖屏优化、支持战绩卡片分享和「挑战我的分数」链接）。\n' +
        '2. 点 🐉 世界Boss（或发「boss」）全服共打共享血条，打完发团本伤害码给我。\n' +
        '3. 点 ⚔ 挑战好友（或发「挑战」）生成挑战码，发给好友；好友发给我即可加入。\n' +
        '4. 点 📅 每日挑战（或发「每日」）每天 00:00 换对手，冲每日榜和每周赛季榜。\n' +
        '5. 常用指令：大厅 / 世界boss / 挑战 / 排行 / 每日 / 战绩 / 任务 / 我的 / 取消 / 语言'
      : '1. Tap ▶ Play to fight (mobile portrait & landscape controls, shareable victory cards & beat-my-score links).\n' +
        '2. Tap 🐉 Boss Raid (or send "boss") to chip down the shared weekly Boss HP bar.\n' +
        '3. Tap ⚔ Challenge friend (or send "challenge") for a code to share with a friend.\n' +
        '4. Tap 📅 Daily fight (or send "daily") for today\'s seeded fight & weekly Season points.\n' +
        '5. Commands: lobby / boss / challenge / rank / daily / profile / missions / mine / cancel / lang',
    buttons: [[{ label: L[p.lang].raid, data: 'nav:raid' }, { label: L[p.lang].my, data: 'nav:profile' }, { label: L[p.lang].lobby, data: 'nav:home' }]],
  }));
}

// ---------------------------------------------------------------- router

async function route(b, p, data, now) {
  if (data === 'nav:home') { b.reply(lobbyCard(p, now, false)); return; }
  if (data === 'nav:rank') { await showRank(b, p, now); return; }
  if (data === 'nav:daily') { await showDaily(b, p, now); return; }
  if (data === 'nav:raid') { await showRaid(b, p, now); return; }
  if (data === 'nav:help') { showHelp(b, p); return; }
  if (data === 'nav:profile') { showProfile(b, p, now); return; }
  if (data === 'nav:mine') { await showMine(b, p, now); return; }
  if (data === 'set:lang') { p.lang = p.lang === 'zh' ? 'en' : 'zh'; saveUser(b, p); b.reply(lobbyCard(p, now, false)); return; }
  if (data === 'ch:new') { await createChallenge(b, p, now, ''); return; }
  if (data.startsWith('ch:vs:')) { await createChallenge(b, p, now, data.slice(6)); return; }
  if (data.startsWith('ch:cancel:')) { await cancelChallenges(b, p, now, data.slice(10)); return; }
  if (data.startsWith('join:')) { await joinChallenge(b, p, data.slice(5).toUpperCase(), now); return; }
  return null;
}

async function handleText(b, user, rawText, now) {
  const text = String(rawText || '').trim();
  const p = await getUser(b, user, now);
  saveUser(b, p);

  // 1. Weekly Boss Raid result code
  const raidParsed = parseRaidCode(text);
  if (raidParsed) {
    if (raidParsed.error) {
      const zh = p.lang === 'zh';
      b.reply(zh ? '团本伤害码校验失败，请直接复制游戏里显示的完整结果码再发给我。' : 'That raid code did not pass verification. Please copy the exact code shown in the game.');
      return;
    }
    return reportRaid(b, p, raidParsed, now);
  }
  if (looksLikeRaidCode(text)) {
    const zh = p.lang === 'zh';
    b.reply(zh ? '团本伤害码格式有误，请直接复制游戏里显示的完整结果码。' : 'That looks like a raid code, but the format is invalid. Please copy the exact code from the game.');
    return;
  }

  // 2. Friend challenge or Daily result code
  const parsed = parseResultCode(text);
  if (parsed) {
    if (parsed.error) {
      const zh = p.lang === 'zh';
      b.reply(zh ? '结果码校验失败，请直接复制游戏里显示的完整结果码再发给我。' : 'That result code did not pass verification. Please copy the exact code shown in the game.');
      return;
    }
    return reportResult(b, p, parsed, now);
  }
  if (looksLikeResultCode(text)) {
    const zh = p.lang === 'zh';
    b.reply(zh ? '结果码格式有误，请直接复制游戏里显示的完整结果码。' : 'That looks like a result code, but the format is invalid. Please copy the exact code from the game.');
    return;
  }

  const low = text.toLowerCase().replace(/^\//, '');
  if (!low || /^(hi|hello|start|menu|home|lobby|你好|大厅|菜单|开始)$/.test(low)) { b.reply(lobbyCard(p, now, false)); return; }
  if (/^(help|规则|帮助|怎么玩|\?)$/.test(low)) { showHelp(b, p); return; }
  if (/^(boss|raid|worldboss|世界boss|团本|讨伐|打boss)$/.test(low)) { await showRaid(b, p, now); return; }
  if (/^(rank|ranks|leaderboard|top|season|排行|排行榜|榜单|赛季)$/.test(low)) { await showRank(b, p, now); return; }
  if (/^(daily|每日|每日挑战|今日)$/.test(low)) { await showDaily(b, p, now); return; }
  if (/^(challenge|new|fight|pk|挑战|约战|发起挑战)$/.test(low)) { await createChallenge(b, p, now, ''); return; }
  if (/^(profile|me|stats|record|missions|mission|任务|成就|战绩|我的战绩)$/.test(low)) { showProfile(b, p, now); return; }
  if (/^(mine|my|challenges|我的|我的挑战)$/.test(low)) { await showMine(b, p, now); return; }
  if (/^(cancel|取消)$/.test(low)) { await cancelChallenges(b, p, now, ''); return; }
  if (/^(lang|language|english|中文|en|zh|语言)$/.test(low)) { p.lang = p.lang === 'zh' ? 'en' : 'zh'; saveUser(b, p); b.reply(lobbyCard(p, now, false)); return; }

  const code = parseChallengeCode(text);
  if (code) return joinChallenge(b, p, code, now);

  const zh = p.lang === 'zh';
  b.reply(buildCard({
    title: zh ? '没看懂这句话' : 'I did not understand that',
    text: zh
      ? '可以发送：世界boss · 挑战 · 好友的挑战码（如 BC-7K4M）· 游戏结果码 · 排行 · 每日 · 战绩 · 帮助'
      : 'Try: boss · challenge · a friend\'s code (like BC-7K4M) · your result code · rank · daily · profile · help',
    buttons: lobbyButtons(p, now),
  }));
}

// ---------------------------------------------------------------- schedule / cleanup

async function cleanup(b, now) {
  const last = Number(await b.kv.get('meta/clean')) || 0;
  if (now - last < 3600 * 1000) return;
  b.kv.put('meta/clean', String(now));
  await rolloverSeason(b, now);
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
  // Keep recent 3 weeks of season boards & raids so KV stays tiny.
  const keepWeeks = new Set([weekKey(now), prevWeekKey(now), weekKey(now - 14 * 86400 * 1000)]);
  for (const { key } of await listAll(b, 'rd/')) {
    if (!keepWeeks.has(key.slice(3))) b.kv.delete(key);
  }
  for (const { key } of await listAll(b, 'lb/s/')) {
    if (!keepWeeks.has(key.slice(5))) b.kv.delete(key);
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
      if (text) await handleText(b, user, text, now);
      else b.reply(lobbyCard(p, now, false));
    }
  },

  async onSchedule(b, { now }) {
    await cleanup(b, now);
  },
};

export const _internal = { FIGHTERS, migrateUser };
