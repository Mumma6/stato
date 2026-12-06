import { PageMetadata, ReferenceSources } from "@stato/core"
import { Context, Predicate, Schema } from "effect"
import { Rpc } from "effect/rpc"

const InspectableGroup = Schema.Struct({
  requests: Schema.ReadonlyMap(Schema.String, Schema.declare<Rpc.AnyWithProps>(Rpc.isRpc)),
  annotations: Schema.declare(Context.isContext),
})

/** Official groups are callable classes; Struct alone rejects a function value. */
const isInspectableGroup = (input: unknown): input is typeof InspectableGroup.Type => {
  return (
    Predicate.hasProperty(input, "requests") &&
    Predicate.hasProperty(input, "annotations") &&
    Schema.is(InspectableGroup)({ requests: input.requests, annotations: input.annotations })
  )
}

/** Validate public inspectable data, then construct an official group for conversion. */
export const RpcDefinition = Schema.Struct({
  ...PageMetadata.fields,
  name: Schema.Trim.check(Schema.isNonEmpty()),
  route: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/)),
  group: Schema.declare(isInspectableGroup),
  version: Schema.Trim.check(Schema.isNonEmpty()),
  guide: Schema.optionalKey(Schema.String),
  referenceSources: Schema.optionalKey(ReferenceSources),
})

export type RpcDefinition = typeof RpcDefinition.Type

export class RpcReferenceError extends Schema.TaggedError<RpcReferenceError>()(
  "RpcReferenceError",
  {
    source: Schema.String,
    detail: Schema.String,
  },
) {
  override get message() {
    return `${this.source}: Cannot document RPC: ${this.detail}`
  }
}
