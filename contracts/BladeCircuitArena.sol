// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ICPU} from "./vendor/ICPU.sol";
import {BladeDuelJudgePinout} from "./BladeDuelJudgePinout.sol";

interface ICircuitFactory {
    function isCPU(address) external view returns (bool);
}

/// @title BladeCircuitArena — On-chain provable duels & clan leaderboard for BLADE CIRCUIT
/// @notice Every duel is judged live on X Layer by the immutable BladeDuelJudge TapeOut circuit.
contract BladeCircuitArena {
    uint8 public constant MAX_FIGHTER_ID = 26; // 27 fighters (0..26)
    uint32 public constant INITIAL_ELO = 1000;
    uint32 public constant MIN_ELO = 100;
    uint32 public constant CLAN_WIN_PTS = 30;
    uint32 public constant CLAN_DRAW_PTS = 10;
    uint32 public constant CLAN_DAILY_PTS = 5;

    address public immutable factory;
    address public immutable cpu;
    uint256 public immutable judgeCircuitId;
    bytes32 public immutable DOMAIN_SEPARATOR;

    bytes32 public constant DUEL_COMMIT_TYPEHASH = keccak256(
        "DuelCommit(bytes4 challengeCode,address player,uint8 fighterId,uint8 myRounds,uint8 oppRounds,bytes5 clanTag,uint64 deadline)"
    );

    struct DuelCommit {
        bytes4 challengeCode; // e.g. "7K4M"
        address player;
        uint8 fighterId;      // 0..26
        uint8 myRounds;       // 0..2
        uint8 oppRounds;      // 0..2
        bytes5 clanTag;       // 0x00 if none, else 2..5 ASCII uppercase chars
        uint64 deadline;
    }

    struct PlayerStats {
        uint32 elo;
        uint32 wins;
        uint32 losses;
        uint32 draws;
        uint16 streak;
        uint16 bestStreak;
        uint8 lastFighter;
        uint32 dailyRuns;
        uint32 lastDailyDay;
        bytes5 clanTag;
        bool registered;
    }

    struct ClanStats {
        uint64 points;
        uint32 wins;
        uint32 draws;
        uint32 dailyRuns;
        bool exists;
    }

    struct DuelRecord {
        bytes4 challengeCode;
        address playerA;
        address playerB;
        uint8 fighterA;
        uint8 fighterB;
        uint8 winner; // 0 = draw, 1 = A, 2 = B
        uint16 eloDelta;
        bytes1 circuitInput;
        bytes1 circuitOutput;
        uint64 settledAt;
    }

    mapping(address => PlayerStats) public players;
    address[] public playerList;

    mapping(bytes5 => ClanStats) public clans;
    bytes5[] public clanList;

    mapping(bytes32 => bool) public usedDuels;
    DuelRecord[] public duels;

    event DuelSettled(
        uint256 indexed duelId,
        bytes4 indexed challengeCode,
        address indexed playerA,
        address playerB,
        uint8 winner,
        uint16 eloDelta,
        bytes1 circuitInput,
        bytes1 circuitOutput
    );

    event DailyRecorded(
        address indexed player,
        uint32 indexed yyyymmdd,
        uint8 fighterId,
        uint8 myRounds,
        uint8 oppRounds,
        bytes5 clanTag
    );

    error BadCpu();
    error BadJudgeCircuit();
    error SamePlayer();
    error ChallengeMismatch();
    error Expired();
    error BadFighter();
    error BadSignature(address expected);
    error AlreadySettled();
    error InvalidBestOf3();
    error AlreadyRecordedDaily();

    constructor(address factory_, address cpu_, uint256 judgeCircuitId_) {
        if (!ICircuitFactory(factory_).isCPU(cpu_)) revert BadCpu();
        (uint32 nIn, uint32 nOut, uint32 nState,) = ICPU(cpu_).circuitInfo(judgeCircuitId_);
        if (nIn != 8 || nOut != 6 || nState != 0) revert BadJudgeCircuit();

        factory = factory_;
        cpu = cpu_;
        judgeCircuitId = judgeCircuitId_;

        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("BladeCircuitArena"),
                keccak256("1"),
                block.chainid,
                address(this)
            )
        );
    }

    function commitDigest(DuelCommit calldata c) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                DUEL_COMMIT_TYPEHASH,
                c.challengeCode,
                c.player,
                c.fighterId,
                c.myRounds,
                c.oppRounds,
                c.clanTag,
                c.deadline
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, structHash));
    }

    function settleDuel(
        DuelCommit calldata a,
        bytes calldata sigA,
        DuelCommit calldata b,
        bytes calldata sigB
    ) external returns (uint256 duelId) {
        if (a.player == b.player || a.player == address(0) || b.player == address(0)) revert SamePlayer();
        if (a.challengeCode != b.challengeCode || a.challengeCode == bytes4(0)) revert ChallengeMismatch();
        if (block.timestamp > a.deadline || block.timestamp > b.deadline) revert Expired();
        if (a.fighterId > MAX_FIGHTER_ID || b.fighterId > MAX_FIGHTER_ID) revert BadFighter();

        if (_recover(commitDigest(a), sigA) != a.player) revert BadSignature(a.player);
        if (_recover(commitDigest(b), sigB) != b.player) revert BadSignature(b.player);

        // Order-independent replay key per (challengeCode, pair of players)
        (address p0, address p1) = a.player < b.player ? (a.player, b.player) : (b.player, a.player);
        bytes32 duelKey = keccak256(abi.encodePacked(a.challengeCode, p0, p1));
        if (usedDuels[duelKey]) revert AlreadySettled();
        usedDuels[duelKey] = true;

        // Evaluate the TapeOut NAND circuit LIVE on chain!
        (bytes memory rawIn, bytes memory rawOut, BladeDuelJudgePinout.Outputs memory out) =
            BladeDuelJudgePinout.evalLive(
                cpu,
                judgeCircuitId,
                BladeDuelJudgePinout.Inputs({
                    aMy: a.myRounds,
                    aOpp: a.oppRounds,
                    bMy: b.myRounds,
                    bOpp: b.oppRounds
                })
            );
        if (!out.valid) revert InvalidBestOf3();

        uint16 delta = uint16(out.eloTier) * 4;
        uint8 winner = out.winA ? 1 : (out.winB ? 2 : 0);

        PlayerStats storage sa = _ensurePlayer(a.player);
        PlayerStats storage sb = _ensurePlayer(b.player);
        sa.lastFighter = a.fighterId;
        sb.lastFighter = b.fighterId;
        if (a.clanTag != bytes5(0)) sa.clanTag = a.clanTag;
        if (b.clanTag != bytes5(0)) sb.clanTag = b.clanTag;

        if (winner == 1) {
            sa.wins += 1;
            sa.streak += 1;
            if (sa.streak > sa.bestStreak) sa.bestStreak = sa.streak;
            sa.elo += delta;

            sb.losses += 1;
            sb.streak = 0;
            sb.elo = sb.elo > MIN_ELO + delta ? sb.elo - delta : MIN_ELO;

            _creditClan(a.clanTag, CLAN_WIN_PTS, true, false);
        } else if (winner == 2) {
            sb.wins += 1;
            sb.streak += 1;
            if (sb.streak > sb.bestStreak) sb.bestStreak = sb.streak;
            sb.elo += delta;

            sa.losses += 1;
            sa.streak = 0;
            sa.elo = sa.elo > MIN_ELO + delta ? sa.elo - delta : MIN_ELO;

            _creditClan(b.clanTag, CLAN_WIN_PTS, true, false);
        } else {
            sa.draws += 1;
            sb.draws += 1;
            _creditClan(a.clanTag, CLAN_DRAW_PTS, false, true);
            if (b.clanTag != a.clanTag) _creditClan(b.clanTag, CLAN_DRAW_PTS, false, true);
        }

        duelId = duels.length;
        duels.push(
            DuelRecord({
                challengeCode: a.challengeCode,
                playerA: a.player,
                playerB: b.player,
                fighterA: a.fighterId,
                fighterB: b.fighterId,
                winner: winner,
                eloDelta: delta,
                circuitInput: rawIn[0],
                circuitOutput: rawOut[0],
                settledAt: uint64(block.timestamp)
            })
        );

        emit DuelSettled(duelId, a.challengeCode, a.player, b.player, winner, delta, rawIn[0], rawOut[0]);
    }

    /// @notice Record a solo daily Best-of-3 run (validated by the same TapeOut circuit).
    function recordDaily(
        uint32 yyyymmdd,
        uint8 fighterId,
        uint8 myRounds,
        uint8 oppRounds,
        bytes5 clanTag
    ) external {
        if (fighterId > MAX_FIGHTER_ID) revert BadFighter();
        PlayerStats storage s = _ensurePlayer(msg.sender);
        if (s.lastDailyDay == yyyymmdd) revert AlreadyRecordedDaily();

        // Check Best-of-3 validity via the live TapeOut circuit (pair with valid dummy 2-0)
        (, , BladeDuelJudgePinout.Outputs memory out) = BladeDuelJudgePinout.evalLive(
            cpu,
            judgeCircuitId,
            BladeDuelJudgePinout.Inputs({ aMy: myRounds, aOpp: oppRounds, bMy: 2, bOpp: 0 })
        );
        if (!out.valid) revert InvalidBestOf3();

        s.lastDailyDay = yyyymmdd;
        s.dailyRuns += 1;
        s.lastFighter = fighterId;
        if (clanTag != bytes5(0)) {
            s.clanTag = clanTag;
            ClanStats storage c = _ensureClan(clanTag);
            c.points += CLAN_DAILY_PTS;
            c.dailyRuns += 1;
        }

        emit DailyRecorded(msg.sender, yyyymmdd, fighterId, myRounds, oppRounds, clanTag);
    }

    function duelCount() external view returns (uint256) { return duels.length; }
    function playerCount() external view returns (uint256) { return playerList.length; }
    function clanCount() external view returns (uint256) { return clanList.length; }

    function _ensurePlayer(address p) internal returns (PlayerStats storage s) {
        s = players[p];
        if (!s.registered) {
            s.elo = INITIAL_ELO;
            s.registered = true;
            playerList.push(p);
        }
    }

    function _ensureClan(bytes5 tag) internal returns (ClanStats storage c) {
        c = clans[tag];
        if (!c.exists) {
            c.exists = true;
            clanList.push(tag);
        }
    }

    function _creditClan(bytes5 tag, uint32 pts, bool isWin, bool isDraw) internal {
        if (tag == bytes5(0)) return;
        ClanStats storage c = _ensureClan(tag);
        c.points += pts;
        if (isWin) c.wins += 1;
        if (isDraw) c.draws += 1;
    }

    function _recover(bytes32 digest, bytes calldata sig) internal pure returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(sig.offset)
            s := calldataload(add(sig.offset, 32))
            v := byte(0, calldataload(add(sig.offset, 64)))
        }
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        // Reject malleable upper-half s values (EIP-2)
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) return address(0);
        return ecrecover(digest, v, r, s);
    }
}
