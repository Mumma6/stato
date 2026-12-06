import { Data, Effect, Schema } from "effect"

import { ExternalHttpUrl } from "./ExternalHttpUrl.js"

export const SocialImage = Schema.Union([
  Schema.String.check(
    Schema.isPattern(/^\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/),
  ),
  ExternalHttpUrl,
])

export const PageLayout = Schema.Literal("landing")

export const PageMetadata = Schema.Struct({
  title: Schema.Trim.check(Schema.isNonEmpty()),
  description: Schema.optionalKey(Schema.String),
  socialImage: Schema.optionalKey(SocialImage),
  draft: Schema.optionalKey(Schema.Boolean),
  order: Schema.optionalKey(Schema.Finite),
  layout: Schema.optionalKey(PageLayout),
})

export type PageMetadata = typeof PageMetadata.Type

export class InvalidPageMetadata extends Data.TaggedError("InvalidPageMetadata")<{
  readonly source: string
  readonly cause: Schema.SchemaError
}> {}

const decode = Schema.decodeUnknownEffect(PageMetadata)

/** Validate an already-parsed value while retaining its location for build diagnostics. */
export const decodePageMetadata = Effect.fn("stato.decodePageMetadata")(
  (source: string, input: unknown) => {
    return decode(input).pipe(
      Effect.mapError((cause) => {
        return new InvalidPageMetadata({ source, cause })
      }),
    )
  },
)
