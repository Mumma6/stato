import type { Heading } from "@stato/core"
import type { Html } from "effect/ui/html"

/** A native fragment link: no clipboard permission or client runtime is needed. */
export const SectionLink = <Message>(
  html: Html.H<Message>,
  heading: Pick<Heading, "id" | "text">,
) => {
  return html.a
    .attrs({
      href: `#${encodeURIComponent(heading.id)}`,
      class: "stato-section-link",
      "aria-label": `Link to section: ${heading.text}`,
    })
    .children()
}
