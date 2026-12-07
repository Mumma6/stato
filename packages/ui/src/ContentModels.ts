import { Document, EnhancementMessages, ReferenceContent, ReferenceMessages } from "@stato/core"
import { Schema } from "effect"
import { Markdown } from "effect/ui/html"

const FileTreeEntryName = Schema.Trim.check(Schema.isPattern(/^[^/\\\p{Cc}]+$/u))

export const ContentIslands = {
  Schema: Schema.Struct({
    ref: Schema.String.check(Schema.isPattern(/^schema:[^\s?#]+$/)),
    explore: Schema.optionalKey(Schema.Literals(["true", "false"])),
  }),
  Callout: Schema.Struct({
    tone: Schema.optionalKey(Schema.Literals(["note", "tip", "warning"])),
    title: Schema.optionalKey(Schema.String),
  }),
  Card: Schema.Struct({ title: Schema.Trim.check(Schema.isNonEmpty()), href: Schema.String }),
  FileTree: Schema.Struct({ label: Schema.optionalKey(Schema.Trim.check(Schema.isNonEmpty())) }),
  TreeDirectory: Schema.Struct({ name: FileTreeEntryName }),
  TreeFile: Schema.Struct({ name: FileTreeEntryName }),
  Steps: Schema.Struct({}),
  Step: Schema.Struct({ title: Schema.Trim.check(Schema.isNonEmpty()) }),
  Tabs: Schema.Struct({ label: Schema.optionalKey(Schema.String) }),
  Tab: Schema.Struct({ title: Schema.Trim.check(Schema.isNonEmpty()) }),
}

export const RenderedContentIslands = {
  ...ContentIslands,
  ProjectComponent: Schema.Struct({ name: Schema.String }),
}

/** Portable compiled reading, never an executable Effect Schema or source module. */
export class EmbeddedSchema extends Schema.Class<EmbeddedSchema>("EmbeddedSchema")({
  identity: Schema.String,
  document: Document,
  reference: ReferenceContent,
}) {}

export class CodeToken extends Schema.Class<CodeToken>("CodeToken")({
  content: Schema.String,
  color: Schema.String.check(Schema.isPattern(/^var\(--stato-code-[a-z-]+\)$/)),
}) {}

export class CodeHighlight extends Schema.Class<CodeHighlight>("CodeHighlight")({
  value: Schema.String,
  language: Schema.String,
  lines: Schema.Array(Schema.Array(CodeToken)),
}) {}

export class ContentPanel extends Schema.Class<ContentPanel>("ContentPanel")({
  title: Schema.String,
  body: Markdown.Document,
  document: Document,
}) {}

export const ContentTabsProperties = Schema.Struct({
  referenceLabels: Schema.optionalKey(ReferenceMessages),
  enhancementLabels: Schema.optionalKey(EnhancementMessages),
  embeddings: Schema.optionalKey(Schema.Array(EmbeddedSchema)),
  label: Schema.String,
  panels: Schema.Array(ContentPanel),
  highlights: Schema.Array(CodeHighlight),
})
