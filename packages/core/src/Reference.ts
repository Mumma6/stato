import { Schema } from "effect"

/** Portable reading data. Official Schema reflection remains owned by docgen. */
export const ReferenceField = Schema.Struct({
  name: Schema.String,
  anchor: Schema.optionalKey(Schema.String),
  type: Schema.String,
  required: Schema.Boolean,
  description: Schema.String,
  constraints: Schema.Array(Schema.String),
  targets: Schema.Array(Schema.String),
})

export const ReferenceSection = Schema.Struct({
  title: Schema.String,
  type: Schema.String,
  description: Schema.String,
  constraints: Schema.Array(Schema.String),
  targets: Schema.Array(Schema.String),
  fields: Schema.Array(ReferenceField),
})

export const ReferenceContent = Schema.Struct({
  guide: Schema.optionalKey(Schema.String),
  side: Schema.Literals(["encoded", "type"]),
  sections: Schema.Array(ReferenceSection),
  limitations: Schema.Array(Schema.String),
})

export type ReferenceField = typeof ReferenceField.Type

export type ReferenceSection = typeof ReferenceSection.Type

export type ReferenceContent = typeof ReferenceContent.Type
