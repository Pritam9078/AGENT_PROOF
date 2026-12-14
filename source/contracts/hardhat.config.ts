import { subtask, type HardhatUserConfig } from "hardhat/config";
import { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } from "hardhat/builtin-tasks/task-names";
import path from "node:path";
import fs from "node:fs";
import "@nomicfoundation/hardhat-toolbox-viem";
import * as dotenv from "dotenv";

dotenv.config();

const SOLC_VERSION = "0.8.24";
const SOLC_LONG_VERSION = "0.8.24+commit.e11b9ed9";

const CHAIN_RPC_URL = process.env.CHAIN_RPC_URL ?? "";
const CHAIN_PRIVATE_KEY = process.env.CHAIN_PRIVATE_KEY ?? "";
const ETHERSCAN_API_KEY = process.env.ETHERSCAN_API_KEY ?? "";

// Prefer local solc package so compilation works reliably offline and in CI
subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async (args: { solcVersion: string }, _hre, runSuper) => {
  if (args.solcVersion === SOLC_VERSION) {
    const compilerPath = path.join(__dirname, "node_modules", "solc", "soljson.js");
    if (fs.existsSync(compilerPath)) {
      return {
        compilerPath,
        isSolcJs: true,
        version: args.solcVersion,
        longVersion: SOLC_LONG_VERSION,
      };
    }
  }
  return runSuper();
});

const config: HardhatUserConfig = {
  solidity: {
    version: SOLC_VERSION,
    settings: { optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    hardhat: {},
    localhost: { url: "http://127.0.0.1:8545" },
    ...(CHAIN_RPC_URL && CHAIN_PRIVATE_KEY
      ? { sepolia: { url: CHAIN_RPC_URL, accounts: [CHAIN_PRIVATE_KEY] } }
      : {}),
  },
  etherscan: {
    apiKey: ETHERSCAN_API_KEY,
  },
};

export default config;
