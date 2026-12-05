import type { RelatedDocument } from "@stato/core"
import { Array } from "effect"
import type { Html } from "effect/ui/html"

/** Static reading context from the published graph, separate from authored headings and content. */
export const LinkedFrom = <Message>(
  html: Html.H<Message>,
  props: {
    readonly documents: ReadonlyArray<RelatedDocument>
    readonly base: string
  },
) => {
  if (props.documents.length === 0) {
    return undefined
  }

  return html.aside.attrs({ class: "stato-linked-from", "aria-label": "Linked from" }).children(
    html.p.class("stato-linked-from-title").children("Linked from"),
    html.p.class("stato-reference-note").children("Pages that link to this document."),
    html.ul(
      Array.map(props.documents, (document) => {
        return html.li.children(
          html.a
            .attr("href", `${props.base}${document.route.slice(1)}`)
            .children(
              html.span(document.title),
              document.draft && html.span.class("stato-linked-from-draft").children("Draft"),
            ),
          document.description && html.p(document.description),
        )
      }),
    ),
  )
}
