import { Schema } from "effect"
import { HttpApiDefinition } from "./http-api.js"
import { SchemaDefinition } from "./index.js"
import { RpcDefinition } from "./RpcDefinition.js"

/** One definition-only entry preserves shared declarations across native adapters. */
export const References = Schema.Struct({
  schemas: Schema.optionalKey(Schema.Array(SchemaDefinition)),
  rpcs: Schema.optionalKey(Schema.Array(RpcDefinition)),
  apis: Schema.optionalKey(Schema.Array(HttpApiDefinition)),
}).check(
  Schema.makeFilter(
    (selection) => {
      return (
        selection.schemas !== undefined ||
        selection.apis !== undefined ||
        selection.rpcs !== undefined
      )
    },
    { expected: "a reference module exporting schemas, apis or rpcs" },
  ),
)

export type References = typeof References.Type
