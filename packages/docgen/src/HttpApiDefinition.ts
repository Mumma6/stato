import { PageMetadata, ReferenceSources } from "@stato/core"
import { Data, Schema } from "effect"
import { HttpApi } from "effect/http-api"

export const HttpApiDefinition = Schema.Struct({
  ...PageMetadata.fields,
  name: Schema.Trim.check(Schema.isNonEmpty()),
  route: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/)),
  api: Schema.declare<HttpApi.Constraint>(HttpApi.isHttpApi),
  guide: Schema.optionalKey(Schema.String),
  referenceSources: Schema.optionalKey(ReferenceSources),
})

export type HttpApiDefinition = typeof HttpApiDefinition.Type

export class HttpApiReferenceError extends Data.TaggedError("HttpApiReferenceError")<{
  readonly source: string
  readonly cause: unknown
}> {
  override get message() {
    return `${this.source}: Cannot document HttpApi: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
  }
}
