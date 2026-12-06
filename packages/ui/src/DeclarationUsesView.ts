import { type DeclarationUses, declarationCoverageNote } from "@stato/core"
import { Array } from "effect"
import type { Html } from "effect/ui/html"

export const DeclarationUsesView = <Message>(html: Html.H<Message>, uses: DeclarationUses) => {
  return html.aside.attrs({ class: "stato-linked-from", "aria-label": "Used by" }).children(
    html.p.class("stato-linked-from-title").children("Used by"),
    html.p.class("stato-reference-note").children(declarationCoverageNote(uses.unresolved)),
    Array.map(uses.groups, ({ label, links }) => {
      return html.div.children(
        html.p.class("stato-linked-from-title").children(label),
        html.ul(
          Array.map(links, ({ label, href }) => {
            return html.li.children(html.a.attr("href", href).children(label))
          }),
        ),
      )
    }),
  )
}
