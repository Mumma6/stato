import { Array, Predicate, Result, Schema } from "effect"
import type { SchemaDefinition } from "./SchemaDefinition.js"

/** Wire identities come from official conversion, never from guessed name suffixes. */
export const referenceIdentifiers = (selection: SchemaDefinition): ReadonlyArray<string> => {
  const identifier = Schema.resolveAnnotations(selection.schema)?.identifier

  const wireIdentifiers = Result.try(() => {
    const document = Schema.toJsonSchemaDocument(selection.schema)

    const reference = Predicate.isReadonlyObject(document.schema) ? document.schema.$ref : undefined

    return Predicate.isString(reference) && reference.startsWith("#/$defs/")
      ? [reference.slice("#/$defs/".length).replace(/~1/g, "/").replace(/~0/g, "~")]
      : []
  }).pipe(
    Result.getOrElse(() => {
      // Opaque Schema references remain readable even when JSON conversion is unsupported.
      return []
    }),
  )

  return Array.dedupe([...(Predicate.isString(identifier) ? [identifier] : []), ...wireIdentifiers])
}
