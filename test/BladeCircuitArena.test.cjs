const { expect } = require("chai");
const { ethers } = require("hardhat");
const fs = require("node:fs");
const path = require("node:path");

describe("BLADE CIRCUIT On-Chain (TapeOut BladeDuelJudge + BladeCircuitArena)", function () {
  let factory, cpu, arena, circuitId, netlistJson;
  let alice, bob, carol;

  async function signCommit(signer, arenaAddr, commit) {
    const net = await ethers.provider.getNetwork();
    const domain = {
      name: "BladeCircuitArena",
      version: "1",
      chainId: net.chainId,
      verifyingContract: arenaAddr,
    };
    const types = {
      DuelCommit: [
        { name: "challengeCode", type: "bytes4" },
        { name: "player", type: "address" },
        { name: "fighterId", type: "uint8" },
        { name: "myRounds", type: "uint8" },
        { name: "oppRounds", type: "uint8" },
        { name: "clanTag", type: "bytes5" },
        { name: "deadline", type: "uint64" },
      ],
    };
    return signer.signTypedData(domain, types, commit);
  }

  function tag5(str) {
    const b = Buffer.alloc(5);
    Buffer.from(str, "ascii").copy(b, 0, 0, 5);
    return "0x" + b.toString("hex");
  }

  function code4(str) {
    const b = Buffer.alloc(4);
    Buffer.from(str, "ascii").copy(b, 0, 0, 4);
    return "0x" + b.toString("hex");
  }

  beforeEach(async function () {
    [alice, bob, carol] = await ethers.getSigners();
    netlistJson = JSON.parse(
      fs.readFileSync(path.join(__dirname, "../blade-duel-judge.netlist.json"), "utf8")
    );

    const Factory = await ethers.getContractFactory("LocalTapeOutFactory");
    factory = await Factory.deploy();
    const CPU = await ethers.getContractFactory("LocalTapeOutCPU");
    cpu = await CPU.deploy(await factory.getAddress());
    await factory.registerCPU(await cpu.getAddress());

    // Tape out BladeDuelJudge on the local NetlistVM CPU!
    const tx = await cpu.tapeout(netlistJson.netlist, netlistJson.nIn, netlistJson.nOut);
    await tx.wait();
    circuitId = await cpu.nextId();

    const Arena = await ethers.getContractFactory("BladeCircuitArena");
    arena = await Arena.deploy(await factory.getAddress(), await cpu.getAddress(), circuitId);
  });

  it("tapes out BladeDuelJudge cleanly on real NetlistVM and verifies circuitInfo", async function () {
    const [nIn, nOut, nState, gateCount] = await cpu.circuitInfo(circuitId);
    expect(nIn).to.equal(8n);
    expect(nOut).to.equal(6n);
    expect(nState).to.equal(0n);
    expect(gateCount).to.equal(BigInt(netlistJson.gateCount));
  });

  it("matches JS reference across key valid & invalid inputs on EVM NetlistVM", async function () {
    const cases = [
      // [aMy, aOpp, bMy, bOpp, expValid, expWinA, expWinB, expTier]
      [2, 0, 0, 2, true, true, false, 6],   // sweep 2-0 vs 0-2 -> +24 ELO
      [2, 0, 1, 2, true, true, false, 5],   // 2-0 vs 1-2 -> +20 ELO
      [2, 0, 2, 1, true, true, false, 4],   // 2-0 vs 2-1 -> +16 ELO
      [2, 1, 2, 1, true, false, false, 0],  // draw 2-1 vs 2-1 -> 0 ELO
      [0, 2, 2, 1, true, false, true, 5],   // B wins 2-1 vs 0-2 -> +20 ELO
      [2, 2, 2, 0, false, false, false, 0], // illegal 2-2
      [1, 1, 2, 0, false, false, false, 0], // illegal 1-1
      [3, 0, 2, 0, false, false, false, 0], // illegal 3-0
    ];
    for (const [am, ao, bm, bo, v, wa, wb, tier] of cases) {
      const inp = "0x" + (am | (ao << 2) | (bm << 4) | (bo << 6)).toString(16).padStart(2, "0");
      const outHex = await cpu.eval(circuitId, inp);
      const outByte = parseInt(outHex, 16);
      expect(Boolean(outByte & 1)).to.equal(v);
      expect(Boolean(outByte & 2)).to.equal(wa);
      expect(Boolean(outByte & 4)).to.equal(wb);
      expect((outByte >> 3) & 7).to.equal(tier);
    }
  });

  it("settles a dual-signed duel via live TapeOut circuit, updates ELO & clans, and measures gas", async function () {
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
    const aCommit = {
      challengeCode: code4("7K4M"),
      player: alice.address,
      fighterId: 0, // 塔姆吉德 (steel)
      myRounds: 2,
      oppRounds: 0,
      clanTag: tag5("TAPE"),
      deadline,
    };
    const bCommit = {
      challengeCode: code4("7K4M"),
      player: bob.address,
      fighterId: 3, // BLONSKR (frostflame)
      myRounds: 1,
      oppRounds: 2,
      clanTag: tag5("XLAB"),
      deadline,
    };

    const arenaAddr = await arena.getAddress();
    const sigA = await signCommit(alice, arenaAddr, aCommit);
    const sigB = await signCommit(bob, arenaAddr, bCommit);

    const tx = await arena.connect(bob).settleDuel(aCommit, sigA, bCommit, sigB);
    const rcpt = await tx.wait();
    console.log("    [gas] settleDuel (including live NetlistVM eval):", rcpt.gasUsed.toString());

    const sa = await arena.players(alice.address);
    const sb = await arena.players(bob.address);
    expect(sa.elo).to.equal(1020n); // diff=2 (2-0 vs 1-2) => tier 5 * 4 = +20 ELO
    expect(sa.wins).to.equal(1n);
    expect(sa.streak).to.equal(1n);
    expect(sb.elo).to.equal(980n);
    expect(sb.losses).to.equal(1n);

    const clanT = await arena.clans(tag5("TAPE"));
    expect(clanT.points).to.equal(30n);
    expect(clanT.wins).to.equal(1n);

    const duel = await arena.duels(0);
    expect(duel.winner).to.equal(1n);
    expect(duel.eloDelta).to.equal(20n);
    expect(await arena.duelCount()).to.equal(1n);
  });

  it("rejects replay, forged signatures, and illegal Best-of-3 scores via the circuit", async function () {
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
    const arenaAddr = await arena.getAddress();

    // 1. Illegal Best-of-3 (2-2) must revert via circuit valid=0
    const badA = {
      challengeCode: code4("BAD1"),
      player: alice.address,
      fighterId: 0,
      myRounds: 2,
      oppRounds: 2,
      clanTag: tag5("TAPE"),
      deadline,
    };
    const okB = {
      challengeCode: code4("BAD1"),
      player: bob.address,
      fighterId: 5,
      myRounds: 2,
      oppRounds: 0,
      clanTag: tag5("XLAB"),
      deadline,
    };
    const sigBadA = await signCommit(alice, arenaAddr, badA);
    const sigOkB = await signCommit(bob, arenaAddr, okB);
    let reverted = false;
    try { await arena.settleDuel(badA, sigBadA, okB, sigOkB); } catch (e) { reverted = e.message.includes("InvalidBestOf3"); }
    expect(reverted).to.equal(true);

    // 2. Forged signature (Carol signs claiming to be Alice)
    const goodA = { ...badA, challengeCode: code4("G00D"), myRounds: 2, oppRounds: 1 };
    const goodB = { ...okB, challengeCode: code4("G00D") };
    const forgedSigA = await signCommit(carol, arenaAddr, goodA);
    const realSigB = await signCommit(bob, arenaAddr, goodB);
    let badSigReverted = false;
    try { await arena.settleDuel(goodA, forgedSigA, goodB, realSigB); } catch (e) { badSigReverted = e.message.includes("BadSignature"); }
    expect(badSigReverted).to.equal(true);

    // 3. Valid settle followed by replay must revert
    const realSigA = await signCommit(alice, arenaAddr, goodA);
    await (await arena.settleDuel(goodA, realSigA, goodB, realSigB)).wait();
    let replayReverted = false;
    try { await arena.settleDuel(goodB, realSigB, goodA, realSigA); } catch (e) { replayReverted = e.message.includes("AlreadySettled"); }
    expect(replayReverted).to.equal(true);
  });

  it("records a solo daily run validated by the TapeOut circuit and enforces once-per-day", async function () {
    const tx = await arena.connect(alice).recordDaily(20270101, 0, 2, 1, tag5("TAPE"));
    const rcpt = await tx.wait();
    console.log("    [gas] recordDaily (including live NetlistVM eval):", rcpt.gasUsed.toString());

    const sa = await arena.players(alice.address);
    expect(sa.dailyRuns).to.equal(1n);
    const clan = await arena.clans(tag5("TAPE"));
    expect(clan.points).to.equal(5n);

    let dup = false;
    try { await arena.connect(alice).recordDaily(20270101, 0, 2, 0, tag5("TAPE")); } catch (e) { dup = e.message.includes("AlreadyRecordedDaily"); }
    expect(dup).to.equal(true);
  });
});
