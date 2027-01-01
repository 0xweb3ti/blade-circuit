// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ICPU} from "../vendor/ICPU.sol";
import {NetlistVM} from "../vendor/NetlistVM.sol";

/// @notice Minimal local TapeOut Factory + CPU running the real NetlistVM.sol for Hardhat tests.
contract LocalTapeOutFactory {
    mapping(address => bool) public isCPU;
    function registerCPU(address cpu) external { isCPU[cpu] = true; }
}

contract LocalTapeOutCPU is ICPU {
    struct Circ {
        bytes nl;
        uint32 nIn;
        uint32 nOut;
        uint32 nState;
        uint32 gateCount;
        bool exists;
    }

    address public immutable factory;
    uint256 public nextId;
    mapping(uint256 => Circ) internal _circ;

    constructor(address factory_) {
        factory = factory_;
    }

    function tapeout(bytes calldata nl, uint32 nIn, uint32 nOut) external returns (uint256 id) {
        (, , uint32 nState, uint32 gateCount) = NetlistVM.analyze(nl, nIn, nOut, factory);
        id = ++nextId;
        _circ[id] = Circ({ nl: nl, nIn: nIn, nOut: nOut, nState: nState, gateCount: gateCount, exists: true });
    }

    function eval(uint256 circuitId, bytes calldata inputs) external view returns (bytes memory outputs) {
        Circ storage c = _circ[circuitId];
        require(c.exists, "no circuit");
        require(c.nState == 0, "stateful");
        (, outputs) = NetlistVM.run(c.nl, c.nIn, c.nOut, "", inputs);
    }

    function step(uint256 circuitId, bytes calldata state, bytes calldata inputs)
        external view returns (bytes memory newState, bytes memory outputs)
    {
        Circ storage c = _circ[circuitId];
        require(c.exists, "no circuit");
        return NetlistVM.run(c.nl, c.nIn, c.nOut, state, inputs);
    }

    function circuitInfo(uint256 circuitId)
        external view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount)
    {
        Circ storage c = _circ[circuitId];
        require(c.exists, "no circuit");
        return (c.nIn, c.nOut, c.nState, c.gateCount);
    }

    function netlist(uint256 circuitId) external view returns (bytes memory) {
        return _circ[circuitId].nl;
    }

    function transistors() external pure returns (address) {
        return address(0);
    }
}
