import { Schema } from "effect"

export const DeclarationUses = Schema.Struct({
  groups: Schema.Array(
    Schema.Struct({
      label: Schema.String,
      links: Schema.Array(Schema.Struct({ label: Schema.String, href: Schema.String })),
    }),
  ),
  unresolved: Schema.Number,
})

export type DeclarationUses = typeof DeclarationUses.Type

export const declarationCoverageNote = (unresolved: number) => {
  return unresolved === 0
    ? "Shows relationships recorded for selected declarations."
    : `Shows relationships recorded for selected declarations. The catalog could not resolve targets for ${unresolved} ${unresolved === 1 ? "relationship" : "relationships"}.`
}
