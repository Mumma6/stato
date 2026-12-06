import { PageMetadata, ReferenceSources } from "@stato/core"
import { Data, Schema } from "effect"

export const SchemaDefinition = Schema.Struct({
  ...PageMetadata.fields,
  title: Schema.optionalKey(PageMetadata.fields.title),
  name: Schema.Trim.check(Schema.isNonEmpty()),
  route: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/))),
  schema: Schema.declare(Schema.isSchema),
  guide: Schema.optionalKey(Schema.String),
  referenceSources: Schema.optionalKey(ReferenceSources),
  side: Schema.optionalKey(Schema.Literals(["encoded", "type"])),
})

export const schemaRoute = (name: string) => {
  const slug = name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[^a-z0-9_-]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()

  return `/reference/${slug || "schema"}/`
}

export type SchemaDefinition = typeof SchemaDefinition.Type

/** Explicit selection in a trusted, definition-only TypeScript module. */
export const SchemaReferences = Schema.Struct({ schemas: Schema.Array(SchemaDefinition) })

export type SchemaReferences = typeof SchemaReferences.Type

export class ReferenceError extends Data.TaggedError("ReferenceError")<{
  readonly source: string
  readonly cause: unknown
}> {
  override get message() {
    return `${this.source}: Cannot inspect Schema definition: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
  }
}
