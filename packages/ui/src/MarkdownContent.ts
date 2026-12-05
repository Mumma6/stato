import type { Document } from "@stato/core"
import { Array, Data, Option } from "effect"
import { type Html, Markdown } from "effect/ui/html"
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
    readonly interactive?: boolean
    readonly componentKey?: string
    readonly embeddings?: ReadonlyArray<EmbeddedSchema>
  },
) => {
  const document = props.document

  const headings = new WeakMap(Array.zip(headingNodes(props.body.blocks), document.headings))

  return Markdown.view(html, props.body, {
    islands: contentViews(
      html,
      props.body,
      document,
      props.highlights ?? [],
      props.embeddings ?? [],
    ),
    views: {
      CodeBlock: (html, block, occurrence) => {
        return CodeBlockView(
          html,
          block,
          props.highlights ?? [],
          props.interactive ?? false,
          `${props.componentKey ?? document.id}:code:${occurrence}`,
        )
      },
      Table: (html, table, headerRow, bodyRows) => {
        return html.div
          .attrs({
            class: "stato-table-scroll",
            role: "region",
            "aria-label": "Documentation table",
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
            SectionLink(html, heading),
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
