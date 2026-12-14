// @ts-nocheck
/// <reference types="node" />
import fs from "node:fs";
import path from "node:path";

/**
 * Copies deployed EVM registry addresses from deployments/<network>.json into source/backend/.env.
 */
const networkName = process.env.HARDHAT_NETWORK ?? "localhost";
const contractsDir = path.resolve(__dirname, "..");
const deploymentFile = path.join(contractsDir, "deployments", `${networkName}.json`);

if (!fs.existsSync(deploymentFile)) {
  console.error(`No deployment manifest at ${deploymentFile}. Run deploy first.`);
  process.exit(1);
}

const deployment = JSON.parse(fs.readFileSync(deploymentFile, "utf8"));
const backendEnvPath = path.resolve(contractsDir, "../backend/.env");

const updates: Record<string, string> = {
  CHAIN_ID: String(deployment.chainId),
  IDENTITY_REGISTRY_ADDRESS: deployment.addresses.IdentityRegistry,
  ASSET_REGISTRY_ADDRESS: deployment.addresses.AssetRegistry,
  AGENT_REGISTRY_ADDRESS: deployment.addresses.AgentRegistry,
  PROOF_REGISTRY_ADDRESS: deployment.addresses.ProofRegistry,
};

let contents = fs.existsSync(backendEnvPath) ? fs.readFileSync(backendEnvPath, "utf8") : "";
for (const [key, value] of Object.entries(updates)) {
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, "m");
  contents = pattern.test(contents) ? contents.replace(pattern, line) : `${contents.trimEnd()}\n${line}\n`;
}
fs.writeFileSync(backendEnvPath, contents.trimStart());

console.log(`Wired contract addresses from ${networkName}.json into source/backend/.env:`);
for (const [k, v] of Object.entries(updates)) {
  console.log(`  ${k}=${v}`);
}
