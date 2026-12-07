import type { Document } from "@stato/core"
import { englishEnhancementMessages, englishReferenceMessages } from "@stato/core"
import { Array, Option, Schema } from "effect"
import type { View } from "effect/ui"
import { type Html, Markdown } from "effect/ui/html"
import {
  type CodeHighlight,
  ContentPanel,
  ContentTabsProperties,
  type EmbeddedSchema,
  RenderedContentIslands,
} from "./ContentModels.js"
import { contentIslands } from "./ContentValidation.js"
import { SchemaReferenceView } from "./SchemaReferenceView.js"

type ContentIslandViews<Message> = {
  readonly [Name in keyof typeof RenderedContentIslands]: (
    html: Html.H<Message>,
    attributes: (typeof RenderedContentIslands)[Name]["Type"],
    content: ReadonlyArray<View.Content<Message>>,
    occurrence: number,
  ) => View.Content<Message>
}

/** The parser and renderer share the exact upstream island vocabulary. */
export const contentViews = <Message>(
  _html: Html.H<Message>,
  body: Markdown.Document,
  document: Document,
  highlights: ReadonlyArray<CodeHighlight>,
  embeddings: ReadonlyArray<EmbeddedSchema>,
  labels = englishReferenceMessages,
  enhancements = englishEnhancementMessages,
) => {
  const tabGroups = Array.filter(contentIslands(body.blocks), (island) => {
    return island.name === "Tabs"
  })

  const views = {
    ProjectComponent: (html, attributes, content) => {
      return html.div.attr("data-stato-component", attributes.name).children(content)
    },
    Schema: (html, attributes) => {
      const embedded = Option.getOrThrow(
        Array.findFirst(embeddings, (entry) => {
          return entry.identity === attributes.ref
        }),
      )
      const link = Option.getOrThrow(
        Array.findFirst(document.links, (link) => {
          return link.target === `@ref/${attributes.ref}`
        }),
      )

      return html.aside
        .class("stato-schema-embed")
        .attr("aria-label", embedded.document.metadata.title)
        .children(
          html.p
            .class("stato-schema-embed-title")
            .children(html.a.attr("href", link.href).children(embedded.document.metadata.title)),
          SchemaReferenceView(html, {
            document: embedded.document,
            reference: embedded.reference,
            embedded: true,
            labels,
            enhancements,
          }),
          attributes.explore === "true" &&
            html.div
              .attrs({
                "data-stato-explorer": attributes.ref,
                "data-stato-explorer-title": embedded.document.metadata.title,
              })
              .children(
                html.p
                  .class("stato-reference-note")
                  .children(enhancements.schemaInteractiveFallback),
              ),
        )
    },
    Callout: (html, attributes, content) => {
      const tone = attributes.tone ?? "note"

      return html.aside
        .attrs({ class: "stato-callout", "data-tone": tone })
        .children(
          html.p
            .class("stato-callout-title")
            .children(
              attributes.title ??
                (tone === "tip"
                  ? enhancements.calloutTip
                  : tone === "warning"
                    ? enhancements.calloutWarning
                    : enhancements.calloutNote),
            ),
          content,
        )
    },
    Card: (html, attributes, content) => {
      const link = Option.getOrThrow(
        Array.findFirst(document.links, (link) => {
          return link.target === attributes.href
        }),
      )

      return html.div
        .class("stato-content-card")
        .children(html.a.attr("href", link.href).children(attributes.title), content)
    },
    FileTree: (html, attributes, content) => {
      return html.ul
        .class("stato-file-tree")
        .attr("aria-label", attributes.label ?? enhancements.fileTree)
        .children(content)
    },
    TreeDirectory: (html, attributes, content) => {
      return html.li.children(
        html.code(`${attributes.name}/`),
        content.length > 0 && html.ul.attr("aria-label", attributes.name).children(content),
      )
    },
    TreeFile: (html, attributes) => {
      return html.li.children(html.code(attributes.name))
    },
    Steps: (html, _attributes, content) => {
      return html.ol.class("stato-steps").children(content)
    },
    Step: (html, attributes, content) => {
      return html.li.children(html.p.class("stato-step-title").children(attributes.title), content)
    },
    Tabs: (html, attributes, content, occurrence) => {
      const node = Option.getOrThrow(Array.get(tabGroups, occurrence))
      const properties = {
        embeddings,
        label: attributes.label ?? enhancements.tabs,
        highlights,
        panels: Array.map(
          Array.filter(node.blocks, (block) => {
            return block._tag === "Island"
          }),
          (panel) => {
            return new ContentPanel({
              title: panel.attributes.title ?? "Tab",
              body: { blocks: panel.blocks },
              document: { ...document, headings: [] },
            })
          },
        ),
      }

      return html.div
        .attrs({
          class: "stato-tabs-fallback",
          "data-stato-tabs": Schema.encodeSync(Schema.fromJsonString(ContentTabsProperties))(
            properties,
          ),
        })
        .children(content)
    },
    Tab: (html, attributes, content) => {
      return html.section
        .class("stato-tab-fallback")
        .children(html.p.class("stato-tab-title").children(attributes.title), content)
    },
  } satisfies ContentIslandViews<Message>

  return Markdown.islandsFor<typeof RenderedContentIslands, Message, typeof views>(
    RenderedContentIslands,
    views,
  )
}
