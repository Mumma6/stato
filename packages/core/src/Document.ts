import { Array, Data, Effect, Option, Schema } from "effect"
import { ExternalHttpUrl } from "./ExternalHttpUrl.js"
import { PageMetadata } from "./PageMetadata.js"
import { ReferenceSources } from "./ReferenceSources.js"

export const Heading = Schema.Struct({
  id: Schema.String,
  aliases: Schema.optionalKey(Schema.Array(Schema.String)),
  text: Schema.String,
  searchText: Schema.optionalKey(Schema.String),
  level: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 6 })),
  declarations: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        name: Schema.String,
        id: Schema.optionalKey(Schema.String),
        detail: Schema.String,
      }),
    ),
  ),
})

export type Heading = typeof Heading.Type

export const DocumentLink = Schema.Struct({
  target: Schema.String,
  image: Schema.Boolean,
  usage: Schema.optionalKey(Schema.Literal("schema-embed")),
  partial: Schema.optionalKey(
    Schema.Struct({
      target: Schema.String,
      sourcePath: Schema.String,
      chain: Schema.Array(Schema.String),
    }),
  ),
  href: Schema.optionalKey(Schema.String),
  documentId: Schema.optionalKey(Schema.String),
})

export type DocumentLink = typeof DocumentLink.Type

/** Renderer-independent facts for one source. Bodies remain in build artifacts. */
export const GuideKey = Schema.String.check(Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/))

export const Document = Schema.Struct({
  id: Schema.String,
  source: Schema.String,
  guideKey: Schema.optionalKey(GuideKey),
  packageMetadata: Schema.optionalKey(Schema.JsonObject),
  mount: Schema.optionalKey(
    Schema.Struct({
      package: Schema.String,
      root: Schema.String,
      sourcePath: Schema.String,
      route: Schema.String,
    }),
  ),
  reference: Schema.optionalKey(Schema.Trim.check(Schema.isNonEmpty())),
  referenceSources: Schema.optionalKey(ReferenceSources),
  guideSource: Schema.optionalKey(
    Schema.Struct({
      url: ExternalHttpUrl,
      mode: Schema.Literals(["edit", "view"]),
    }),
  ),
  route: Schema.String,
  metadata: PageMetadata,
  headings: Schema.Array(Heading),
  tocTitleId: Schema.optionalKey(Schema.String),
  symbols: Schema.optionalKey(Schema.Array(Schema.String)),
  links: Schema.Array(DocumentLink),
  text: Schema.String,
})

export type Document = typeof Document.Type

export const guideIdentity = (document: Document) => {
  if (document.guideKey === undefined) {
    return undefined
  }

  return document.mount === undefined
    ? `guide:site:${document.guideKey}`
    : `guide:package:${encodeURIComponent(document.mount.package)}:${document.guideKey}`
}

export class InvalidContentPath extends Data.TaggedError("InvalidContentPath")<{
  readonly source: string
}> {}

/** Paths are relative to the content root and use forward slashes. */
export const routeFromPath = Effect.fn("stato.routeFromPath")(function* (source: string) {
  const segments = source.slice(0, -3).split("/")

  if (
    !source.endsWith(".md") ||
    Array.some(segments, (part) => {
      return !/^[a-zA-Z0-9_-]+$/.test(part)
    })
  ) {
    return yield* new InvalidContentPath({ source })
  }

  const parts = Option.contains(Array.last(segments), "index")
    ? Array.dropRight(segments, 1)
    : segments

  return parts.length === 0 ? "/" : `/${Array.join(parts, "/")}/`
})
