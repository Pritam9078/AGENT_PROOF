// @ts-nocheck
import hre from "hardhat";
import fs from "node:fs";
import path from "node:path";

/**
 * Deploys all four AgentProof registry contracts:
 *   IdentityRegistry, AssetRegistry, AgentRegistry, ProofRegistry
 *
 * Usage:
 *   npm run deploy:hardhat   (in-memory EVM verification)
 *   npm run deploy:local     (against `npx hardhat node`)
 *   npm run deploy:sepolia   (against Ethereum Sepolia with CHAIN_RPC_URL + CHAIN_PRIVATE_KEY)
 */
async function main() {
  const [deployer] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();
  const admin = deployer.account.address;
  const writer = process.env.BACKEND_WRITER_ADDRESS ?? admin;

  console.log(`Deploying AgentProof contracts on network "${hre.network.name}"...`);
  console.log(`Admin:  ${admin}`);
  console.log(`Writer: ${writer}\n`);

  const identity = await hre.viem.deployContract("IdentityRegistry", [admin]);
  const asset = await hre.viem.deployContract("AssetRegistry", [admin]);
  const agent = await hre.viem.deployContract("AgentRegistry", [admin]);
  const proof = await hre.viem.deployContract("ProofRegistry", [admin]);

  const registries = {
    IdentityRegistry: identity,
    AssetRegistry: asset,
    AgentRegistry: agent,
    ProofRegistry: proof,
  };

  for (const [name, contract] of Object.entries(registries)) {
    console.log(`${name.padEnd(18)} ${contract.address}`);
    if (writer.toLowerCase() !== admin.toLowerCase()) {
      await contract.write.setWriter([writer as `0x${string}`, true]);
    }
  }

  const networkName = hre.network.name;
  const record = {
    network: networkName,
    chainId: Number(await publicClient.getChainId()),
    admin,
    writer,
    deployedAt: new Date().toISOString(),
    addresses: Object.fromEntries(Object.entries(registries).map(([n, c]) => [n, c.address])),
  };

  const outDir = path.join(process.cwd(), "deployments");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `${networkName}.json`), JSON.stringify(record, null, 2));

  console.log(`\nSaved deployment manifest to deployments/${networkName}.json`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
