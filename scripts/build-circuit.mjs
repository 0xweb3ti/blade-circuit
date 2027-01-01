// Builds the BladeDuelJudge TapeOut combinational circuit (8 inputs, 6 outputs, 0 LATCH).
// TAP-02 netlist format: OP_NAND = 0x00 + u24(a) + u24(b).
// Signal 0 = GND (0), Signal 1 = VCC (1), Signals 2..9 = inputs[0..7].
// Outputs are the last 6 signals: [valid, winA, winB, elo0, elo1, elo2].
// Run: node scripts/build-circuit.mjs
import { writeFileSync } from "node:fs";

const nIn = 8;
const records = [];
const sig = () => 1 + nIn + records.length; // signal index of just-pushed gate
const NAND = (a, b) => { records.push([0, a, b]); return sig(); };
const NOT = (a) => NAND(a, a);
const AND = (a, b) => NOT(NAND(a, b));
const OR = (a, b) => NAND(NOT(a), NOT(b));
const XOR = (a, b) => {
  const n = NAND(a, b);
  return NAND(NAND(a, n), NAND(b, n));
};
const XNOR = (a, b) => NOT(XOR(a, b));
const BUF = (a) => NOT(NOT(a));

// Input pins (TAP-02 little-endian bit order)
const aMy0 = 2, aMy1 = 3, aOpp0 = 4, aOpp1 = 5;
const bMy0 = 6, bMy1 = 7, bOpp0 = 8, bOpp1 = 9;

function playerRank(m0, m1, o0, o1) {
  const mIs2 = AND(m1, NOT(m0));
  const oIs2 = AND(o1, NOT(o0));
  const mLe1 = NOT(m1);
  const oLe1 = NOT(o1);
  const win = AND(mIs2, oLe1);   // (2,0) or (2,1)
  const loss = AND(oIs2, mLe1);  // (0,2) or (1,2)
  const valid = OR(win, loss);
  const r1 = win;
  const r0 = OR(AND(win, NOT(o0)), AND(loss, m0));
  return { valid, r1, r0 };
}

const A = playerRank(aMy0, aMy1, aOpp0, aOpp1);
const B = playerRank(bMy0, bMy1, bOpp0, bOpp1);

const bothValid = AND(A.valid, B.valid);
const eq1 = XNOR(A.r1, B.r1);
const aGtB = OR(AND(A.r1, NOT(B.r1)), AND(eq1, AND(A.r0, NOT(B.r0))));
const bGtA = OR(AND(B.r1, NOT(A.r1)), AND(eq1, AND(B.r0, NOT(A.r0))));

const winA = AND(bothValid, aGtB);
const winB = AND(bothValid, bGtA);
const hasWinner = OR(winA, winB);

// diff == 3: (3,0) or (0,3)
const aIs3 = AND(A.r1, A.r0);
const aIs0 = AND(NOT(A.r1), NOT(A.r0));
const bIs3 = AND(B.r1, B.r0);
const bIs0 = AND(NOT(B.r1), NOT(B.r0));
const isSweep3 = OR(AND(winA, AND(aIs3, bIs0)), AND(winB, AND(bIs3, aIs0)));

// diff == 2: hasWinner & !isSweep3 & (A.r1 ^ B.r1) & XNOR(A.r0, B.r0)
const diff1 = XOR(A.r1, B.r1);
const same0 = XNOR(A.r0, B.r0);
const isDiff2 = AND(AND(hasWinner, NOT(isSweep3)), AND(diff1, same0));

const e0 = isDiff2;
const e1 = isSweep3;
const e2 = hasWinner;

// Emit final 6 output signals in exact order:
// bit 0: valid, bit 1: winA, bit 2: winB, bit 3: e0, bit 4: e1, bit 5: e2
// Use BUF(x) so outputs are guaranteed to be the final 6 contiguous signals.
const outSignals = [bothValid, winA, winB, e0, e1, e2];
const invOut = outSignals.map(NOT);
for (const s of invOut) NOT(s);

const u24 = (n) => n.toString(16).padStart(6, "0");
const netlist = "0x" + records.map(([op, a, b]) => `0${op}${u24(a)}${u24(b)}`).join("");

// Local JS simulator of NetlistVM to exhaustively verify all 256 possible 8-bit inputs!
function sim(inByte) {
  const vals = new Uint8Array(2 + nIn + records.length);
  vals[0] = 0;
  vals[1] = 1;
  for (let i = 0; i < nIn; i++) vals[2 + i] = (inByte >> i) & 1;
  let pos = 2 + nIn;
  for (const [, a, b] of records) {
    vals[pos++] = (vals[a] & vals[b]) ? 0 : 1;
  }
  let out = 0;
  const start = vals.length - 6;
  for (let i = 0; i < 6; i++) out |= (vals[start + i] << i);
  return out;
}

function refJudge(inByte) {
  const aMy = inByte & 3;
  const aOpp = (inByte >> 2) & 3;
  const bMy = (inByte >> 4) & 3;
  const bOpp = (inByte >> 6) & 3;
  const rank = (m, o) => {
    if (m === 2 && o === 0) return 3;
    if (m === 2 && o === 1) return 2;
    if (m === 1 && o === 2) return 1;
    if (m === 0 && o === 2) return 0;
    return -1;
  };
  const ra = rank(aMy, aOpp);
  const rb = rank(bMy, bOpp);
  if (ra < 0 || rb < 0) return 0;
  const valid = 1;
  const winA = ra > rb ? 1 : 0;
  const winB = rb > ra ? 1 : 0;
  const diff = Math.abs(ra - rb);
  const tier = diff === 0 ? 0 : diff === 1 ? 4 : diff === 2 ? 5 : 6;
  return valid | (winA << 1) | (winB << 2) | (tier << 3);
}

let mismatches = 0;
for (let x = 0; x < 256; x++) {
  const got = sim(x);
  const exp = refJudge(x);
  if (got !== exp) {
    console.error(`MISMATCH at 0x${x.toString(16)}: got 0x${got.toString(16)}, expected 0x${exp.toString(16)}`);
    mismatches++;
  }
}
if (mismatches > 0) process.exit(1);

const artifact = {
  name: "BladeDuelJudge",
  nIn,
  nOut: 6,
  nState: 0,
  gateCount: records.length,
  bytes: (netlist.length - 2) / 2,
  netlist,
};
writeFileSync(new URL("../blade-duel-judge.netlist.json", import.meta.url), JSON.stringify(artifact, null, 2) + "\n");
console.log(`OK: BladeDuelJudge built — ${records.length} NAND gates, 0 LATCH, ${artifact.bytes} bytes. All 256/256 inputs verified!`);
