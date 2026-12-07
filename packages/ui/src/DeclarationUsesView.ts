import {
  type DeclarationUses,
  declarationCoverageNote,
  englishReferenceMessages,
} from "@stato/core"
import { Array } from "effect"
import type { Html } from "effect/ui/html"

export const DeclarationUsesView = <Message>(
  html: Html.H<Message>,
  uses: DeclarationUses,
  label = englishReferenceMessages.usedBy,
) => {
  return html.aside.attrs({ class: "stato-linked-from", "aria-label": label }).children(
    html.p.class("stato-linked-from-title").children(label),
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
