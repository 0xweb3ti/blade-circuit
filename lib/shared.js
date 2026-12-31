// Shared rules for BLADE CIRCUIT · 像素格斗 (Service Account side).
// The game (blade/index.html, "TapeTape lobby bridge") uses the SAME roster order,
// hash, seed, week key, and result-code checksum, so both sides always agree.

// Where the game lives: GitHub Pages.
export const GAME_URL = 'https://0xweb3ti.github.io/blade-circuit/blade/';

// Roster in the exact order of ROSTER in the game. id = game id, n/zh = display names.
export const FIGHTERS = [
  { id: 'steel', n: '塔姆吉德', zh: '塔姆吉德' },
  { id: 'phoenix', n: 'KEXIN', zh: 'KEXIN' },
  { id: 'voltfox', n: 'VOLT FOX', zh: '金目机狐' },
  { id: 'frostflame', n: 'BLONSKR', zh: 'BLONSKR' },
  { id: 'sheep', n: 'COOL SHEEP', zh: '墨镜羊' },
  { id: 'pepe', n: 'M61火神', zh: 'M61火神' },
  { id: 'diva', n: 'STAR DIVA', zh: '星光歌姬' },
  { id: 'cowboy', n: 'CYBER COWBOY', zh: '赛博牛仔' },
  { id: 'ox', n: 'YINYANG OX', zh: '阴阳牛魔' },
  { id: 'coral', n: 'CORAL KNIGHT', zh: '赤珊焰骑' },
  { id: 'sage', n: 'BRUCE', zh: 'BRUCE' },
  { id: 'fan', n: 'RYAN', zh: 'RYAN' },
  { id: 'cat', n: 'JIM', zh: 'JIM' },
  { id: 'flameboss', n: '昆哥', zh: '昆哥' },
  { id: 'thunder', n: 'THUNDER EMPEROR', zh: '雷霆圣主' },
  { id: 'capy', n: 'CAPY BOSS', zh: '水豚大佬' },
  { id: 'mechafox', n: 'MECHA FOX', zh: '机甲赤狐' },
  { id: 'miner', n: 'TAIYANG', zh: 'TAIYANG' },
  { id: 'link', n: 'LINK BOT', zh: '链上机器人' },
  { id: 'tina', n: 'TINA', zh: 'TINA' },
  { id: 'lattice', n: 'LATTICE', zh: 'LATTICE' },
  { id: 'junchi', n: 'JUNCHI', zh: 'JUNCHI' },
  { id: 'xiaohe', n: 'XIAOHE', zh: 'XIAOHE' },
  { id: 'pony', n: 'PONY', zh: 'PONY' },
  { id: 'web3lgx', n: 'WEB3LGX', zh: 'WEB3LGX' },
  { id: 'hanli', n: 'HAN LI', zh: '韩Li' },
  { id: 'susan', n: 'SUSAN', zh: '苏珊' },
];

export function fighterIndex(id) {
  return FIGHTERS.findIndex((f) => f.id === id);
}

export function fighterName(id, lang = 'en') {
  const f = FIGHTERS.find((x) => x.id === id);
  if (!f) return id;
  return lang === 'zh' ? f.zh : f.n;
}

// FNV-1a 32-bit over UTF-16 code units (ASCII input only).
export function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// Opponent + seed for a challenge (key = code) or a daily fight (key = "D" + YYYYMMDD).
export function setupFor(key) {
  return {
    opp: FIGHTERS[fnv('blade:opp:' + key) % FIGHTERS.length].id,
    seed: fnv('blade:seed:' + key) % 1000000,
  };
}

const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford, no I L O U
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // no I L O 0 1

export function checksum(body) {
  const h = fnv('blade-result:' + body);
  return B32[h % 32] + B32[(h >>> 5) % 32] + B32[(h >>> 10) % 32];
}

// Result code: BC-<key>-<W|L><myRounds><oppRounds>-<FIGHTER>-<XXX>
// key = 4-char challenge code, or D + YYYYMMDD for a daily fight.
export function makeResultCode(key, win, my, opp, fighterId) {
  const body = key + '-' + (win ? 'W' : 'L') + my + opp + '-' + fighterId.toUpperCase();
  return 'BC-' + body + '-' + checksum(body);
}

export function parseResultCode(text) {
  const s = String(text || '').toUpperCase().replace(/[\s_]+/g, '').replace(/[–—]/g, '-');
  const m = /^BC-?(D\d{8}|[A-Z2-9]{4})-?([WL])([0-2])([0-2])-?([A-Z0-9]{2,12})-?([0-9A-Z]{3})$/.exec(s);
  if (!m) return null;
  const [, key, wl, a, bq, fid, chk] = m;
  const my = Number(a), opp = Number(bq);
  const win = wl === 'W';
  // Best of 3: the winner has exactly 2 rounds, the loser fewer than 2.
  if (win ? !(my === 2 && opp <= 1) : !(opp === 2 && my <= 1)) return { error: 'score' };
  const idx = FIGHTERS.findIndex((f) => f.id.toUpperCase() === fid);
  if (idx < 0) return { error: 'fighter' };
  const body = key + '-' + wl + my + opp + '-' + fid;
  if (checksum(body) !== chk) return { error: 'checksum' };
  return { key, daily: /^D\d{8}$/.test(key), win, my, opp, fighter: FIGHTERS[idx].id };
}

export function looksLikeResultCode(text) {
  return /^BC[\s-]?D?\d/i.test(String(text || '').trim()) && /-?[WL]\d\d/i.test(String(text || ''));
}

// Weekly Community Boss Raid & Season helpers (ISO week in UTC+8, Monday 00:00 reset).
export const RAID_MAX_HP = 5000;
export const RAID_MIN_DMG = 1;
export const RAID_MAX_DMG = 999;

export function weekKey(now) {
  const d = new Date(now + UTC8_MS);
  // Shift to Thursday of the same ISO week (UTC methods on the UTC+8 shifted Date).
  const dayNum = d.getUTCDay() || 7; // Mon=1 .. Sun=7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const weekNo = Math.ceil((((d.getTime() - yearStart) / 86400000) + 1) / 7);
  return d.getUTCFullYear() + 'W' + String(weekNo).padStart(2, '0');
}

export function prevWeekKey(now) {
  return weekKey(now - 7 * 86400 * 1000);
}

export function raidSetupFor(wk) {
  return {
    opp: FIGHTERS[fnv('blade:raid:' + wk) % FIGHTERS.length].id,
    seed: fnv('blade:rseed:' + wk) % 1000000,
    maxHp: RAID_MAX_HP,
  };
}

// Clan tag passed by the bot in game links (&cl=TAG). 2-5 letters/digits only.
export function sanitizeClanTag(tag) {
  const t = String(tag || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return t.length >= 2 && t.length <= 5 ? t : '';
}

export function withClan(url, tag) {
  const t = sanitizeClanTag(tag);
  if (!t) return url;
  return url + (url.includes('?') ? '&' : '?') + 'cl=' + t;
}

export function playUrl(tag) {
  return withClan(GAME_URL, tag);
}

export function raidUrl(wk, opp, seed, tag) {
  return withClan(GAME_URL + '?r=' + wk + '&f=' + opp + '&s=' + seed, tag);
}

// Raid result code: BC-R<YYYYWww>-D<dmg>-<FIGHTER>-<XXX>
export function makeRaidCode(wk, dmg, fighterId) {
  const d = Math.max(RAID_MIN_DMG, Math.min(RAID_MAX_DMG, Math.round(dmg)));
  const body = 'R' + String(wk).toUpperCase() + '-D' + d + '-' + fighterId.toUpperCase();
  return 'BC-' + body + '-' + checksum(body);
}

export function parseRaidCode(text) {
  const s = String(text || '').toUpperCase().replace(/[\s_]+/g, '').replace(/[–—]/g, '-');
  const m = /^BC-?R(\d{4}W\d{2})-?D(\d{1,3})-?([A-Z0-9]{2,12})-?([0-9A-Z]{3})$/.exec(s);
  if (!m) return null;
  const [, week, dmgStr, fid, chk] = m;
  const dmg = Number(dmgStr);
  if (!Number.isFinite(dmg) || dmg < RAID_MIN_DMG || dmg > RAID_MAX_DMG) return { error: 'dmg' };
  const idx = FIGHTERS.findIndex((f) => f.id.toUpperCase() === fid);
  if (idx < 0) return { error: 'fighter' };
  const body = 'R' + week + '-D' + dmg + '-' + fid;
  if (checksum(body) !== chk) return { error: 'checksum' };
  return { week, dmg, fighter: FIGHTERS[idx].id };
}

export function looksLikeRaidCode(text) {
  return /^BC[\s-]?R\d{4}W\d{2}/i.test(String(text || '').trim());
}

export function hpBar(hp, maxHp, slots = 10) {
  const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0));
  const filled = hp > 0 ? Math.max(1, Math.round(ratio * slots)) : 0;
  return '🟥'.repeat(filled) + '⬜'.repeat(slots - filled);
}

// Challenge code typed by a user: "BC-7K4M", "7k4m", "join 7K4M", "加入 BC-7K4M".
export function parseChallengeCode(text) {
  const s = String(text || '').toUpperCase().trim();
  const m = /^(?:\/?(?:JOIN|加入|接受)\s*)?(?:BC[\s-]?)?([A-Z2-9]{4})$/.exec(s);
  if (!m) return null;
  return m[1];
}

export function challengeUrl(code, opp, seed, vsName, tag) {
  let u = GAME_URL + '?c=' + code + '&f=' + opp + '&s=' + seed;
  if (vsName) u += '&vs=' + encodeURIComponent(String(vsName).slice(0, 18));
  return withClan(u, tag);
}

export function dailyUrl(day, opp, seed, tag) {
  return withClan(GAME_URL + '?d=' + day + '&f=' + opp + '&s=' + seed, tag);
}

export const UTC8_MS = 8 * 3600 * 1000;
export function todayKey(now) {
  return new Date(now + UTC8_MS).toISOString().slice(0, 10);
}
export function dailyKey(day) {
  return 'D' + day.replace(/-/g, '');
}
export function dayFromDailyKey(key) {
  const d = key.slice(1);
  return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8);
}
