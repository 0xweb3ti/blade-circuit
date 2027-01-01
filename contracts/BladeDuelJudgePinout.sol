// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ICPU} from "./vendor/ICPU.sol";

/// @title BladeDuelJudgePinout — Typed TAP-02 wrapper for the BladeDuelJudge TapeOut circuit
library BladeDuelJudgePinout {
    error PinOverflow(string pin);
    error BadCircuitReply();

    struct Inputs {
        uint8 aMy;   // bits 0-1 (0..2)
        uint8 aOpp;  // bits 2-3 (0..2)
        uint8 bMy;   // bits 4-5 (0..2)
        uint8 bOpp;  // bits 6-7 (0..2)
    }

    struct Outputs {
        bool valid;    // bit 0
        bool winA;     // bit 1
        bool winB;     // bit 2
        uint8 eloTier; // bits 3-5 (0, 4, 5, 6 -> *4 = 0, 16, 20, 24 ELO)
    }

    function packInputs(Inputs memory p) internal pure returns (bytes memory b) {
        if (p.aMy > 3) revert PinOverflow("aMy");
        if (p.aOpp > 3) revert PinOverflow("aOpp");
        if (p.bMy > 3) revert PinOverflow("bMy");
        if (p.bOpp > 3) revert PinOverflow("bOpp");
        uint8 v = p.aMy | (p.aOpp << 2) | (p.bMy << 4) | (p.bOpp << 6);
        b = new bytes(1);
        b[0] = bytes1(v);
    }

    function unpackOutputs(bytes memory y) internal pure returns (Outputs memory o) {
        if (y.length != 1) revert BadCircuitReply();
        uint8 v = uint8(y[0]);
        o.valid = (v & 0x01) != 0;
        o.winA = (v & 0x02) != 0;
        o.winB = (v & 0x04) != 0;
        o.eloTier = (v >> 3) & 0x07;
    }

    /// @notice Live on-chain evaluation against a TapeOut Processor (ICPU).
    function evalLive(address processor, uint256 circuitId, Inputs memory i)
        internal
        view
        returns (bytes memory rawIn, bytes memory rawOut, Outputs memory o)
    {
        rawIn = packInputs(i);
        rawOut = ICPU(processor).eval(circuitId, rawIn);
        o = unpackOutputs(rawOut);
    }
}
