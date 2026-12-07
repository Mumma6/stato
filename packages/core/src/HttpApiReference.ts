import { Schema } from "effect"

const ReferenceLink = Schema.Struct({ label: Schema.String, target: Schema.String })

const WireType = Schema.Struct({
  label: Schema.String,
  target: Schema.optionalKey(Schema.String),
})

export const HttpApiWireReading = Schema.Struct({
  ...WireType.fields,
  fields: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        name: Schema.String,
        required: Schema.Boolean,
        description: Schema.String,
        type: WireType,
      }),
    ),
  ),
})

export type HttpApiWireReading = typeof HttpApiWireReading.Type

const WireSchema = {
  schema: Schema.String,
  reading: Schema.optionalKey(HttpApiWireReading),
}

const ApiMedia = Schema.Struct({ contentType: Schema.String, ...WireSchema })

export const HttpApiOperation = Schema.Struct({
  id: Schema.String,
  operationId: Schema.String,
  method: Schema.String,
  path: Schema.String,
  summary: Schema.String,
  description: Schema.String,
  groups: Schema.Array(Schema.String),
  deprecated: Schema.Boolean,
  security: Schema.String,
  parameters: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      location: Schema.String,
      required: Schema.Boolean,
      description: Schema.String,
      ...WireSchema,
    }),
  ),
  request: Schema.Array(ApiMedia),
  requestRequired: Schema.Boolean,
  responses: Schema.Array(
    Schema.Struct({
      status: Schema.String,
      description: Schema.String,
      content: Schema.Array(ApiMedia),
      headers: Schema.String,
    }),
  ),
  links: Schema.Array(ReferenceLink),
})

export const HttpApiContent = Schema.Struct({
  imported: Schema.optionalKey(Schema.Literal(true)),
  version: Schema.String,
  description: Schema.String,
  download: Schema.String,
  guide: Schema.optionalKey(Schema.String),
  operations: Schema.Array(HttpApiOperation),
  schemas: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      ...WireSchema,
      links: Schema.Array(ReferenceLink),
    }),
  ),
  securitySchemes: Schema.String,
  limitations: Schema.Array(Schema.String),
})

export type HttpApiOperation = typeof HttpApiOperation.Type

export type HttpApiContent = typeof HttpApiContent.Type
