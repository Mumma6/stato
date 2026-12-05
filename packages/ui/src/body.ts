import { HttpApiContent, ReferenceContent, RpcContent } from "@stato/core"
import { Schema } from "effect"
import { Markdown } from "effect/ui/html"

import { CodeHighlight, EmbeddedSchema } from "./ContentModels.js"

export class MarkdownBody extends Schema.TaggedClass<MarkdownBody>()("MarkdownBody", {
  document: Markdown.Document,
  highlights: Schema.optionalKey(Schema.Array(CodeHighlight)),
  embeddings: Schema.optionalKey(Schema.Array(EmbeddedSchema)),
}) {}

export class SchemaReferenceBody extends Schema.TaggedClass<SchemaReferenceBody>()(
  "SchemaReferenceBody",
  {
    reference: ReferenceContent,
  },
) {}

export class HttpApiBody extends Schema.TaggedClass<HttpApiBody>()("HttpApiBody", {
  content: HttpApiContent,
  explorers: Schema.optionalKey(Schema.Array(Schema.String)),
}) {}

export class RpcBody extends Schema.TaggedClass<RpcBody>()("RpcBody", {
  content: RpcContent,
}) {}

export const PageBody = Schema.Union([MarkdownBody, SchemaReferenceBody, HttpApiBody, RpcBody])

export type PageBody = typeof PageBody.Type
