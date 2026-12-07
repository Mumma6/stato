import { PageMetadata, ReferenceSources } from "@stato/core"
import { Schema } from "effect"

const localJson = Schema.String.check(
  Schema.isPattern(/^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*\.json$/u),
)

export const OpenApiDefinition = Schema.Struct({
  ...PageMetadata.fields,
  name: Schema.Trim.check(Schema.isNonEmpty()),
  route: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/u)),
  source: localJson,
  files: Schema.optionalKey(Schema.Array(localJson)),
  guide: Schema.optionalKey(Schema.String),
  referenceSources: Schema.optionalKey(ReferenceSources),
})

export type OpenApiDefinition = typeof OpenApiDefinition.Type
