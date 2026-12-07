import { Schema } from "effect"
import { CliDefinition } from "./CliDefinition.js"
import { HttpApiDefinition } from "./http-api.js"
import { SchemaDefinition } from "./index.js"
import { OpenApiDefinition } from "./OpenApiDefinition.js"
import { RpcDefinition } from "./RpcDefinition.js"

/** One definition-only entry preserves shared declarations across native adapters. */
export const References = Schema.Struct({
  openApis: Schema.optionalKey(Schema.Array(OpenApiDefinition)),
  clis: Schema.optionalKey(Schema.Array(CliDefinition)),
  schemas: Schema.optionalKey(Schema.Array(SchemaDefinition)),
  rpcs: Schema.optionalKey(Schema.Array(RpcDefinition)),
  apis: Schema.optionalKey(Schema.Array(HttpApiDefinition)),
}).check(
  Schema.makeFilter(
    (selection) => {
      return (
        selection.schemas !== undefined ||
        selection.apis !== undefined ||
        selection.rpcs !== undefined ||
        selection.clis !== undefined ||
        selection.openApis !== undefined
      )
    },
    { expected: "a reference module exporting schemas, apis, rpcs, clis or openApis" },
  ),
)

type DecodedReferences = typeof References.Type
type DecodedSchema = typeof SchemaDefinition.Type

/** Static Schema selections use Effect's schema marker across compatible versions.
 * The build still validates and inspects the actual schema before publishing.
 */
export type References = Omit<DecodedReferences, "schemas"> & {
  readonly schemas?: ReadonlyArray<
    Omit<DecodedSchema, "schema"> & {
      readonly schema: Pick<Schema.Top, "~effect/Schema/Schema"> & {
        readonly ast: { readonly _tag: string }
      }
    }
  >
}

export { type CliReading, generateCliReference } from "./CliReference.js"

export { generateExternalOpenApi } from "./ExternalOpenApi.js"
