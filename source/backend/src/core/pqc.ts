import crypto from "node:crypto";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { getDb } from "../database/client.js";
import { nowIso } from "./time.js";
import { sha256, sha3_512 } from "./hash.js";

function deriveSealKey(): Buffer {
  const secret = process.env.PQC_MASTER_KEY || "agentproof-pqc-kms-seal-v1";
  return crypto.createHash("sha256").update(secret).digest();
}

function encryptSecretBytes(rawBytes: Uint8Array): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveSealKey(), iv);
  const encrypted = Buffer.concat([cipher.update(rawBytes), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    iv: iv.toString("hex"),
    tag: tag.toString("hex"),
    data: encrypted.toString("hex"),
  });
}

function decryptSecretBytes(payloadJson: string): Uint8Array {
  const parsed = JSON.parse(payloadJson) as { iv: string; tag: string; data: string };
  const decipher = crypto.createDecipheriv("aes-256-gcm", deriveSealKey(), Buffer.from(parsed.iv, "hex"));
  decipher.setAuthTag(Buffer.from(parsed.tag, "hex"));
  return new Uint8Array(Buffer.concat([decipher.update(Buffer.from(parsed.data, "hex")), decipher.final()]));
}

export interface WorkspacePqcKeyBundle {
  workspaceId: string;
  kemPublicKey: Uint8Array;
  kemSecretKey: Uint8Array;
  dsaPublicKey: Uint8Array;
  dsaSecretKey: Uint8Array;
  dsaFingerprint: string;
  kemFingerprint: string;
}

const pqcKeyQueues = new Map<string, Promise<WorkspacePqcKeyBundle>>();

export function getOrCreateWorkspacePqcKeys(workspaceId: string): Promise<WorkspacePqcKeyBundle> {
  const existingQueue = pqcKeyQueues.get(workspaceId);
  if (existingQueue) {
    return existingQueue.then(() => loadOrProvisionKeys(workspaceId));
  }
  const p = loadOrProvisionKeys(workspaceId);
  pqcKeyQueues.set(workspaceId, p);
  return p;
}

async function loadOrProvisionKeys(workspaceId: string): Promise<WorkspacePqcKeyBundle> {
  const db = getDb();
  const row = await db.get(`SELECT * FROM workspace_pqc_keys WHERE workspace_id = ?`, [workspaceId]);

  if (row) {
    try {
      const kemPub = new Uint8Array(Buffer.from(row.kem_public_key, "hex"));
      const kemSec = decryptSecretBytes(row.kem_secret_key_enc);
      const dsaPub = new Uint8Array(Buffer.from(row.dsa_public_key, "hex"));
      const dsaSec = decryptSecretBytes(row.dsa_secret_key_enc);
      return {
        workspaceId,
        kemPublicKey: kemPub,
        kemSecretKey: kemSec,
        dsaPublicKey: dsaPub,
        dsaSecretKey: dsaSec,
        dsaFingerprint: sha256(row.dsa_public_key).slice(0, 24),
        kemFingerprint: sha256(row.kem_public_key).slice(0, 24),
      };
    } catch {
      // Fall through to re-provision cleanly if key seal changed
    }
  }

  const kem = ml_kem768.keygen();
  const dsa = ml_dsa65.keygen();
  const kemPubHex = Buffer.from(kem.publicKey).toString("hex");
  const dsaPubHex = Buffer.from(dsa.publicKey).toString("hex");
  const ts = nowIso();

  if (row) {
    await db.run(
      `UPDATE workspace_pqc_keys
       SET kem_public_key = ?, kem_secret_key_enc = ?, dsa_public_key = ?, dsa_secret_key_enc = ?, updated_at = ?
       WHERE workspace_id = ?`,
      [kemPubHex, encryptSecretBytes(kem.secretKey), dsaPubHex, encryptSecretBytes(dsa.secretKey), ts, workspaceId],
    );
  } else {
    await db.run(
      `INSERT INTO workspace_pqc_keys (workspace_id, kem_public_key, kem_secret_key_enc, dsa_public_key, dsa_secret_key_enc, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [workspaceId, kemPubHex, encryptSecretBytes(kem.secretKey), dsaPubHex, encryptSecretBytes(dsa.secretKey), ts, ts],
    );
  }

  return {
    workspaceId,
    kemPublicKey: kem.publicKey,
    kemSecretKey: kem.secretKey,
    dsaPublicKey: dsa.publicKey,
    dsaSecretKey: dsa.secretKey,
    dsaFingerprint: sha256(dsaPubHex).slice(0, 24),
    kemFingerprint: sha256(kemPubHex).slice(0, 24),
  };
}

export interface MlKemSealedEnvelope {
  algorithm: "ML-KEM-768 + AES-256-GCM + SHA3-512";
  kemCiphertextHex: string;
  ivHex: string;
  authTagHex: string;
  encryptedHex: string;
  sha3_512: string;
}

export function sealWithMlKemAesGcm(plaintext: string, kemPublicKey: Uint8Array): MlKemSealedEnvelope {
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(kemPublicKey);
  const aesKey = crypto.createHash("sha256").update(sharedSecret).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", aesKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    algorithm: "ML-KEM-768 + AES-256-GCM + SHA3-512",
    kemCiphertextHex: Buffer.from(cipherText).toString("hex"),
    ivHex: iv.toString("hex"),
    authTagHex: authTag.toString("hex"),
    encryptedHex: encrypted.toString("hex"),
    sha3_512: sha3_512(plaintext),
  };
}

export function unsealWithMlKemAesGcm(envelope: MlKemSealedEnvelope, kemSecretKey: Uint8Array): string {
  const sharedSecret = ml_kem768.decapsulate(Buffer.from(envelope.kemCiphertextHex, "hex"), kemSecretKey);
  const aesKey = crypto.createHash("sha256").update(sharedSecret).digest();
  const decipher = crypto.createDecipheriv("aes-256-gcm", aesKey, Buffer.from(envelope.ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(envelope.authTagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(envelope.encryptedHex, "hex")), decipher.final()]).toString("utf8");
}

export function signWithMlDsa(messageText: string, dsaSecretKey: Uint8Array): string {
  const sig = ml_dsa65.sign(Buffer.from(messageText, "utf8"), dsaSecretKey);
  return Buffer.from(sig).toString("hex");
}

export function verifyWithMlDsa(messageText: string, signatureHex: string, dsaPublicKey: Uint8Array): boolean {
  try {
    return ml_dsa65.verify(Buffer.from(signatureHex, "hex"), Buffer.from(messageText, "utf8"), dsaPublicKey);
  } catch {
    return false;
  }
}

export async function generateWorkspacePqcAttestation(params: {
  workspaceId: string;
  sha256HeadHash: string;
  checkedCount: number;
  chainValid: boolean;
}) {
  const keys = await getOrCreateWorkspacePqcKeys(params.workspaceId);
  const sha3HeadHash = sha3_512(`${params.workspaceId}|${params.checkedCount}|${params.sha256HeadHash}|${params.chainValid}`);
  const checkpointPayload = JSON.stringify({
    workspaceId: params.workspaceId,
    checkedCount: params.checkedCount,
    chainValid: params.chainValid,
    sha256HeadHash: params.sha256HeadHash,
    sha3HeadHash,
  });

  const dsaSignatureHex = signWithMlDsa(checkpointPayload, keys.dsaSecretKey);
  const dsaVerified = verifyWithMlDsa(checkpointPayload, dsaSignatureHex, keys.dsaPublicKey);

  const sealedEnvelope = sealWithMlKemAesGcm(checkpointPayload, keys.kemPublicKey);
  const decrypted = unsealWithMlKemAesGcm(sealedEnvelope, keys.kemSecretKey);
  const kemEnvelopeVerified = decrypted === checkpointPayload && sha3_512(decrypted) === sealedEnvelope.sha3_512;

  return {
    standard: "Hybrid SHA-256 + SHA3-512 + NIST FIPS 203/204 PQC",
    algorithms: [
      "SHA-256 Sequential Chain",
      "SHA3-512 Quantum-Resistant Digest (FIPS 202)",
      "ML-DSA-65 Dilithium Signature (FIPS 204)",
      "ML-KEM-768 + AES-256-GCM Sealed Envelope (FIPS 203)",
    ],
    sha3HeadHash,
    dsaFingerprint: keys.dsaFingerprint,
    kemFingerprint: keys.kemFingerprint,
    dsaSignaturePreview: `${dsaSignatureHex.slice(0, 32)}…`,
    dsaSignatureBytes: Math.floor(dsaSignatureHex.length / 2),
    dsaVerified,
    kemCiphertextPreview: `${sealedEnvelope.kemCiphertextHex.slice(0, 32)}…`,
    kemCiphertextBytes: Math.floor(sealedEnvelope.kemCiphertextHex.length / 2),
    kemEnvelopeVerified,
    sealedEnvelope,
    dsaSignatureHex,
    dsaPublicKeyHex: Buffer.from(keys.dsaPublicKey).toString("hex"),
  };
}
