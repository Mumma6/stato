import type { Document, ReferenceContent } from "@stato/core"
import { Array, Option } from "effect"
import type { Html } from "effect/ui/html"
import { SectionLink } from "./SectionLink.js"

export const SchemaReferenceView = <M>(
  html: Html.H<M>,
  props: {
    readonly reference: ReferenceContent
    readonly document: Document
    readonly embedded?: boolean
  },
) => {
  return html.div.class("stato-reference").children(
    html.p
      .class("stato-reference-side")
      .children(
        html.span("Effect Schema"),
        html.strong(
          props.reference.side === "encoded"
            ? "Encoded representation"
            : "Decoded type representation",
        ),
      ),
    html.p
      .class("stato-reference-note")
      .children(
        "Derived from the definition without running its decoder or application services. Required means required within the containing object. This structural reference does not reproduce runtime validation.",
      ),
    Array.map(props.reference.sections, (section, index) => {
      const heading = props.document.headings[index]

      return html.section.children(
        props.embedded
          ? html.p.class("stato-reference-caption").children(section.title)
          : html.h2
              .attrs({ id: heading?.id, "aria-label": section.title })
              .children(section.title, heading && SectionLink(html, heading)),
        html.pre
          .attrs({ tabindex: "0", role: "group", "aria-label": `${section.title} type` })
          .children(html.code(section.type)),
        section.description && html.p(section.description),
        section.constraints.length > 0 &&
          html.ul(
            Array.map(section.constraints, (constraint) => {
              return html.li(constraint)
            }),
          ),
        section.targets.length > 0 &&
          ReferenceLinks(html, { targets: section.targets, document: props.document }),
        section.fields.length > 0 &&
          html.div.class("stato-reference-fields").children(
            html.p.class("stato-reference-caption").children("Fields"),
            Array.map(section.fields, (field) => {
              return html.div
                .attrs({
                  class: "stato-reference-field",
                  id: props.embedded ? undefined : field.anchor,
                })
                .children(
                  html.div
                    .class("stato-reference-field-header")
                    .children(
                      html.code(field.name),
                      !props.embedded &&
                        field.anchor &&
                        SectionLink(html, { id: field.anchor, text: field.name }),
                      html.span
                        .class(field.required ? "stato-required" : "stato-optional")
                        .children(field.required ? "Required" : "Optional"),
                    ),
                  html.pre
                    .attrs({ tabindex: "0", role: "group", "aria-label": `${field.name} type` })
                    .children(html.code(field.type)),
                  field.description && html.p(field.description),
                  field.constraints.length > 0 &&
                    html.ul(
                      Array.map(field.constraints, (constraint) => {
                        return html.li(constraint)
                      }),
                    ),
                  field.targets.length > 0 &&
                    ReferenceLinks(html, {
                      targets: field.targets,
                      document: props.document,
                    }),
                )
            }),
          ),
      )
    }),
    props.reference.limitations.length > 0 &&
      html.aside.class("stato-reference-limits").children(
        html.strong("Representation limits"),
        html.ul(
          Array.map(props.reference.limitations, (limit) => {
            return html.li(limit)
          }),
        ),
      ),
    props.reference.guide &&
      html.p(
        html.a
          .attr(
            "href",
            Option.getOrThrow(
              Array.findFirst(props.document.links, (link) => {
                return link.target === props.reference.guide
              }),
            ).href,
          )
          .children("Read the guide"),
      ),
    html.p
      .class("stato-reference-source")
      .children("Definition: ", html.code(props.document.source)),
  )
}

const ReferenceLinks = <M>(
  html: Html.H<M>,
  props: { readonly targets: ReadonlyArray<string>; readonly document: Document },
) => {
  return html.p.class("stato-reference-links").children(
    "References: ",
    Array.map(props.targets, (target) => {
      const heading = Option.getOrThrow(
        Array.findFirst(props.document.headings, (entry) => {
          return entry.id === target.slice(1)
        }),
      )

      const link = Option.getOrThrow(
        Array.findFirst(props.document.links, (entry) => {
          return entry.target === target
        }),
      )

      return html.a.attr("href", link.href).children(heading.text)
    }),
  )
}
