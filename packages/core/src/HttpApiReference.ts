import { Schema } from "effect"

const ReferenceLink = Schema.Struct({ label: Schema.String, target: Schema.String })

const ApiMedia = Schema.Struct({ contentType: Schema.String, schema: Schema.String })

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
      schema: Schema.String,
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
  version: Schema.String,
  description: Schema.String,
  download: Schema.String,
  guide: Schema.optionalKey(Schema.String),
  operations: Schema.Array(HttpApiOperation),
  schemas: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      schema: Schema.String,
      links: Schema.Array(ReferenceLink),
    }),
  ),
  securitySchemes: Schema.String,
  limitations: Schema.Array(Schema.String),
})

export type HttpApiOperation = typeof HttpApiOperation.Type

export type HttpApiContent = typeof HttpApiContent.Type
