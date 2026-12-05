import { type Effect, Predicate, Schema } from "effect"

export interface SchemaExplorerDefinition {
  readonly schema: Schema.Top
  readonly validate: (input: unknown) => Effect.Effect<unknown, Schema.SchemaError>
}

/** Explicit browser boundary: only service-free decoders can be registered. */
export const schemaExplorer = <S extends Schema.Top & Schema.ConstraintDecoder<unknown>>(
  schema: S,
): SchemaExplorerDefinition => {
  return { schema, validate: Schema.decodeUnknownEffect(schema, { errors: "all" }) }
}

const isDefinition = (value: unknown): value is SchemaExplorerDefinition => {
  return (
    Predicate.hasProperty(value, "schema") &&
    Schema.isSchema(value.schema) &&
    Predicate.hasProperty(value, "validate") &&
    Predicate.isFunction(value.validate)
  )
}

export const SchemaExplorerDefinitions = Schema.Record(
  Schema.String.check(Schema.isPattern(/^schema:[^\s?#]+$/)),
  Schema.declare(isDefinition),
)

export type SchemaExplorerDefinitions = typeof SchemaExplorerDefinitions.Type
