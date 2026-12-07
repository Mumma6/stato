import type { Document, EnhancementMessages, ReferenceMessages } from "@stato/core"
import { englishEnhancementMessages, readerMessage } from "@stato/core"
import { Array, Data, Option } from "effect"
import { type Html, Markdown } from "effect/ui/html"
import type { StaticDiagram } from "./body.js"
import { CodeBlockView } from "./CodeBlockView.js"
import type { CodeHighlight, EmbeddedSchema } from "./ContentModels.js"
import { contentViews } from "./ContentViews.js"
import { headingNodes } from "./markdown.js"
import { SectionLink } from "./SectionLink.js"

class HeadingMismatch extends Data.TaggedError("HeadingMismatch")<{ readonly source: string }> {}

export const MarkdownContent = <M>(
  html: Html.H<M>,
  props: {
    readonly document: Document
    readonly body: Markdown.Document
    readonly highlights?: ReadonlyArray<CodeHighlight>
    readonly diagrams?: ReadonlyArray<StaticDiagram>
    readonly interactive?: boolean
    readonly componentKey?: string
    readonly referenceLabels?: ReferenceMessages | undefined
    readonly enhancementLabels?: EnhancementMessages | undefined
    readonly embeddings?: ReadonlyArray<EmbeddedSchema>
  },
) => {
  const document = props.document
  const enhancements = props.enhancementLabels ?? englishEnhancementMessages

  const headings = new WeakMap(Array.zip(headingNodes(props.body.blocks), document.headings))

  return Markdown.view(html, props.body, {
    islands: contentViews(
      html,
      props.body,
      document,
      props.highlights ?? [],
      props.embeddings ?? [],
      props.referenceLabels,
      props.enhancementLabels,
    ),
    views: {
      CodeBlock: (html, block, occurrence) => {
        const alt =
          Option.getOrUndefined(block.meta)
            ?.match(/^alt="([^"\p{Cc}]+)"$/u)?.[1]
            ?.trim() || block.value.match(/^\s*accTitle:\s*(\S[^\r\n]*)/mu)?.[1]?.trim()
        const diagram = Array.findFirst(props.diagrams ?? [], (diagram) => {
          return (
            diagram.source === block.value &&
            diagram.alt === alt &&
            Option.contains(block.language, diagram.language)
          )
        })

        if (Option.isSome(diagram)) {
          const { alt, url } = diagram.value

          return html.figure.class("stato-diagram").children(
            html.div
              .attrs({
                class: "stato-diagram-scroll",
                tabindex: "0",
                role: "region",
                "aria-label": alt,
              })
              .children(html.img.attrs({ src: url, alt, loading: "lazy" })),
            html.figcaption(
              html.a
                .attrs({
                  href: url,
                  "aria-label": readerMessage(enhancements.openNamedDiagram, "title", alt),
                })
                .children(enhancements.openDiagram),
            ),
          )
        }

        return CodeBlockView(
          html,
          block,
          props.highlights ?? [],
          props.interactive ?? false,
          `${props.componentKey ?? document.id}:code:${occurrence}`,
          props.enhancementLabels?.copy,
        )
      },
      Table: (html, table, headerRow, bodyRows) => {
        return html.div
          .attrs({
            class: "stato-table-scroll",
            role: "region",
            "aria-label": enhancements.documentationTable,
            tabindex: "0",
          })
          .children(Markdown.defaultViews.Table(html, table, headerRow, bodyRows))
      },
      Heading: (html, node, content) => {
        const heading = headings.get(node)

        if (heading === undefined) {
          throw new HeadingMismatch({ source: document.source })
        }

        return html[`h${node.level}`]
          .attrs({ id: heading.id, "aria-label": heading.text })
          .children(
            (heading.aliases ?? []).map((id) => {
              return html.span.attrs({ id, "aria-hidden": "true" }).children()
            }),
            content,
            SectionLink(html, heading, props.enhancementLabels),
          )
      },
      Link: (html, node, content) => {
        return Markdown.defaultViews.Link(
          html,
          {
            ...node,
            url:
              Option.getOrUndefined(
                Array.findFirst(document.links, (link) => {
                  return !link.image && link.target === node.url
                }),
              )?.href ?? node.url,
          },
          content,
        )
      },
      Image: (html, node) => {
        return Markdown.defaultViews.Image(html, {
          ...node,
          url:
            Option.getOrUndefined(
              Array.findFirst(document.links, (link) => {
                return link.image && link.target === node.url
              }),
            )?.href ?? node.url,
        })
      },
    },
  })
}
