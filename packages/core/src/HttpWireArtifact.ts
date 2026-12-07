import { createHash } from "node:crypto"
import { Option, Schema } from "effect"

export const wireArtifactDigest = (content: string) => {
  return createHash("sha256").update(content, "utf8").digest("hex")
}

const parse = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.JsonObject))

export const wireArtifacts = (files: ReadonlyMap<string, string>) => {
  const decoded = new Map<
    string,
    {
      readonly sha256: string
      readonly value: Schema.JsonObject
    }
  >()

  for (const [file, content] of files) {
    const value = Option.getOrUndefined(parse(content))
    if (value !== undefined) {
      decoded.set(file, { sha256: wireArtifactDigest(content), value })
    }
  }

  return decoded
}
