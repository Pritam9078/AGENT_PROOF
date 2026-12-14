import crypto from "node:crypto";

export function newId(prefix: string): string {
  const rand = crypto.randomBytes(6).toString("hex");
  return `${prefix}_${rand}`;
}

export function newTraceId(): string {
  return `trc_${crypto.randomBytes(10).toString("hex")}`;
}
