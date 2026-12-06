import { createHash } from "node:crypto"

export const sourceDigest = (source: string) => {
  return createHash("sha256").update(source, "utf8").digest("hex")
}
