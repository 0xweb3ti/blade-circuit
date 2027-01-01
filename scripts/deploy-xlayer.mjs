// X Layer mainnet deployment script with createCPU support (dry-run by default).
// Usage:
//   node scripts/deploy-xlayer.mjs                               # dry-run cost preflight
//   PRIVATE_KEY=0x... node scripts/deploy-xlayer.mjs --broadcast # create BLADE CIRCUIT CPU + mint + tapeout + deploy Arena
// Resumable env vars: PROCESSOR=0x... CIRCUIT_ID=...
import { ethers } from "ethers";
import fs from "node:fs";

const RPC = process.env.XLAYER_RPC || "https://rpc.xlayer.tech";
const FACTORY = process.env.FACTORY || "0x1f09DAeFA827f02CBb40967cc91b259763760761";
const BROADCAST = process.argv.includes("--broadcast");

const CPU_NAME = process.env.CPU_NAME || "BLADE CIRCUIT";
const CPU_SYMBOL = process.env.CPU_SYMBOL || "BLADE";
const CPU_STORY = process.env.CPU_STORY || "On-chain provable duel judge processor for BLADE CIRCUIT pixel fighting game.";
const CPU_SUPPLY = BigInt(process.env.CPU_SUPPLY || "10000000");
const CPU_MINT_PRICE = BigInt(process.env.CPU_MINT_PRICE || "0");

const netlistJson = JSON.parse(fs.readFileSync(new URL("../blade-duel-judge.netlist.json", import.meta.url), "utf8"));
const arenaArtifact = JSON.parse(fs.readFileSync(new URL("../artifacts/contracts/BladeCircuitArena.sol/BladeCircuitArena.json", import.meta.url), "utf8"));

const factoryAbi = [
  "function bem() view returns (address)",
  "function deployFee() view returns (uint256)",
  "function protocolFee() view returns (uint256)",
  "function cpuCount() view returns (uint256)",
  "function createCPU(string,string,string,uint256,uint256) returns (address transistorsAddr, address circuitsAddr)",
  "event CPUCreated(address indexed circuits, address indexed transistors, address indexed creator, string name, uint256 supply, uint256 mintPrice)"
];
const erc20Abi = [
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)"
];
const cpuAbi = [
  "function transistors() view returns (address)",
  "function TAPEOUT_FEE() view returns (uint256)",
  "function tapeout(bytes nl, uint32 nIn, uint32 nOut) payable returns (uint256)",
  "function eval(uint256,bytes) view returns (bytes)",
  "event TapedOut(uint256 indexed circuitId, address indexed author, uint32 gateCount, uint32 nState)"
];
const transAbi = [
  "function mintPrice() view returns (uint256)",
  "function protocolFee() view returns (uint256)",
  "function mint(uint256 id, uint256 amount)",
  "function balanceOf(address,uint256) view returns (uint256)"
];

async function main() {
  const provider = new ethers.JsonRpcProvider(RPC);
  const feeData = await provider.getFeeData();
  const gasPrice = feeData.gasPrice ?? 20_000_000n;
  const factory = new ethers.Contract(FACTORY, factoryAbi, provider);
  const [bemAddr, deployFee, protoFee] = await Promise.all([factory.bem(), factory.deployFee(), factory.protocolFee()]);
  const bem = new ethers.Contract(bemAddr, erc20Abi, provider);
  const bemDec = Number(await bem.decimals());
  const nNand = BigInt(netlistJson.gateCount);
  const tapeoutFee = 1_300_000_000_000_000n; // 0.0013 OKB
  const estGas = 3_000_000n; // 6 txs total
  const estGasCost = estGas * gasPrice;

  console.log("X Layer Preflight (New BLADE CIRCUIT Processor + BladeDuelJudge + BladeCircuitArena):");
  console.log("  Factory:", FACTORY);
  console.log("  BEM token:", bemAddr, "(decimals=" + bemDec + ")");
  console.log("  Step 1 createCPU fee:", ethers.formatUnits(deployFee, bemDec), "BEM");
  console.log("  Step 2 mint(" + nNand + " NAND) fee:", ethers.formatUnits(protoFee, bemDec), "BEM (mintPrice=0)");
  console.log("  Step 3 tapeout fee:", ethers.formatEther(tapeoutFee), "OKB");
  console.log("  Est. total gas (~3.0M @", Number(gasPrice) / 1e9, "gwei):", ethers.formatEther(estGasCost), "OKB");
  console.log("  TOTAL est. cost:", ethers.formatUnits(deployFee + protoFee, bemDec), "BEM +", ethers.formatEther(tapeoutFee + estGasCost), "OKB");

  if (!BROADCAST) {
    console.log("\nDry-run only. Pass --broadcast with PRIVATE_KEY=... to deploy.");
    return;
  }

  if (!process.env.PRIVATE_KEY) throw new Error("Missing PRIVATE_KEY");
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const bemW = bem.connect(wallet);
  const factoryW = factory.connect(wallet);

  let cpuAddr = process.env.PROCESSOR || "";
  let transAddr = "";
  let procNum = null;

  if (!cpuAddr) {
    if ((await bem.allowance(wallet.address, FACTORY)) < deployFee) {
      await (await bemW.approve(FACTORY, deployFee)).wait();
    }
    const r = await (await factoryW.createCPU(CPU_NAME, CPU_SYMBOL, CPU_STORY, CPU_SUPPLY, CPU_MINT_PRICE)).wait();
    const parsed = r.logs.map((l) => { try { return factory.interface.parseLog(l); } catch { return null; } }).find((p) => p && p.name === "CPUCreated");
    cpuAddr = parsed.args.circuits;
    transAddr = parsed.args.transistors;
    procNum = Number((await factory.cpuCount()) - 1n);
    console.log("1. Created CPU #" + procNum + ":", cpuAddr, "Transistors:", transAddr);
  }

  const cpu = new ethers.Contract(cpuAddr, cpuAbi, wallet);
  if (!transAddr) transAddr = await cpu.transistors();
  const tr = new ethers.Contract(transAddr, transAbi, wallet);

  let circuitId = process.env.CIRCUIT_ID ? BigInt(process.env.CIRCUIT_ID) : 0n;
  if (circuitId === 0n) {
    const bal = await tr.balanceOf(wallet.address, 0);
    if (bal < nNand) {
      const need = nNand - bal;
      const costBem = (await tr.mintPrice()) * need + (await tr.protocolFee());
      if ((await bem.allowance(wallet.address, transAddr)) < costBem) {
        await (await bemW.approve(transAddr, costBem)).wait();
      }
      await (await tr.mint(0, need)).wait();
      console.log("2. Minted", need.toString(), "NAND");
    }
    const tf = await cpu.TAPEOUT_FEE();
    const rTape = await (await cpu.tapeout(netlistJson.netlist, netlistJson.nIn, netlistJson.nOut, { value: tf })).wait();
    const ev = rTape.logs.map((l) => { try { return cpu.interface.parseLog(l); } catch { return null; } }).find((p) => p && p.name === "TapedOut");
    circuitId = ev.args.circuitId;
    console.log("3. Taped out circuitId:", circuitId.toString());
  }

  const ArenaFactory = new ethers.ContractFactory(arenaArtifact.abi, arenaArtifact.bytecode, wallet);
  const arena = await ArenaFactory.deploy(FACTORY, cpuAddr, circuitId);
  await arena.waitForDeployment();
  const arenaAddr = await arena.getAddress();
  console.log("4. Deployed BladeCircuitArena:", arenaAddr);
  console.log(JSON.stringify({ factory: FACTORY, cpu: cpuAddr, transistors: transAddr, processorNumber: procNum, circuitId: Number(circuitId), arena: arenaAddr }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
