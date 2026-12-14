import { expect } from "chai";
import hre from "hardhat";
import { keccak256, toHex } from "viem";

describe("AgentProof Smart Contract Registries", function () {
  it("deploys all four registries, registers agents & identities, and appends immutable PQC proofs", async function () {
    const [admin, other] = await hre.viem.getWalletClients();
    const adminAddr = admin.account.address;

    const identity = await hre.viem.deployContract("IdentityRegistry", [adminAddr]);
    const asset = await hre.viem.deployContract("AssetRegistry", [adminAddr]);
    const agent = await hre.viem.deployContract("AgentRegistry", [adminAddr]);
    const proof = await hre.viem.deployContract("ProofRegistry", [adminAddr]);

    const idCommit = keccak256(toHex("user:pritam@agentproof.dev"));
    const orgCommit = keccak256(toHex("ws_core_ops"));
    await identity.write.registerIdentity([idCommit, orgCommit]);
    expect(await identity.read.isActive([idCommit])).to.equal(true);

    const agtCommit = keccak256(toHex("agt_sentinel"));
    const capCommit = keccak256(toHex('["verify_policy","scan_payload"]'));
    await agent.write.registerAgent([agtCommit, orgCommit, capCommit]);
    expect(await agent.read.isActive([agtCommit])).to.equal(true);

    await agent.write.setActive([agtCommit, false]);
    expect(await agent.read.isActive([agtCommit])).to.equal(false);

    const assetId = keccak256(toHex("eval_bundle_v1"));
    const metaCommit = keccak256(toHex("sha3-512:meta"));
    await asset.write.mint([assetId, orgCommit, metaCommit]);
    const assetRes = await asset.read.getAsset([assetId]);
    expect(assetRes[0]).to.equal(true);

    const proofCommit = keccak256(toHex("sha256:head_001"));
    const pqcDigest = keccak256(toHex("sha3-512:head_001"));
    await proof.write.anchor([proofCommit, orgCommit, pqcDigest]);
    expect(await proof.read.isAnchored([proofCommit])).to.equal(true);

    const verified = await proof.read.verify([proofCommit]);
    expect(verified[0]).to.equal(true);
    expect(verified[2]).to.equal(pqcDigest);

    // Proof overwrite must revert
    let reverted = false;
    try {
      await proof.write.anchor([proofCommit, orgCommit, pqcDigest]);
    } catch {
      reverted = true;
    }
    expect(reverted).to.equal(true);

    // Unauthorized writer must revert
    let unauthReverted = false;
    try {
      const proofAsOther = await hre.viem.getContractAt("ProofRegistry", proof.address, {
        client: { wallet: other },
      });
      await proofAsOther.write.anchor([keccak256(toHex("tamper")), orgCommit, pqcDigest]);
    } catch {
      unauthReverted = true;
    }
    expect(unauthReverted).to.equal(true);
  });
});
