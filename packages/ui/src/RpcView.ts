import type { Document, ReferenceContent, RpcContent } from "@stato/core"
import { Array, Option } from "effect"
import type { Html } from "effect/ui/html"
import { SectionLink } from "./SectionLink.js"

const href = (document: Document, target: string) => {
  return Option.getOrThrow(
    Array.findFirst(document.links, (link) => {
      return link.target === target
    }),
  ).href
}

/** Inline schema facts; only contract headings participate in the page TOC. */
const ContractReading = <Message>(html: Html.H<Message>, reading: ReferenceContent) => {
  return html.div.class("stato-reference").children(
    Array.map(reading.sections, (section) => {
      return html.div.class("stato-rpc-schema").children(
        html.p.class("stato-reference-caption").children(section.title),
        html.pre
          .attrs({ tabindex: "0", role: "group", "aria-label": `${section.title} type` })
          .children(html.code(section.type)),
        section.description && html.p(section.description),
        html.ul(
          Array.map(section.constraints, (constraint) => {
            return html.li(constraint)
          }),
        ),
        Array.map(section.fields, (field) => {
          return html.div.class("stato-reference-field").children(
            html.div
              .class("stato-reference-field-header")
              .children(
                html.code(field.name),
                html.span
                  .class(field.required ? "stato-required" : "stato-optional")
                  .children(field.required ? "Required" : "Optional"),
              ),
            html.pre
              .attrs({ tabindex: "0", role: "group", "aria-label": `${field.name} type` })
              .children(html.code(field.type)),
            field.description && html.p(field.description),
            html.ul(
              Array.map(field.constraints, (constraint) => {
                return html.li(constraint)
              }),
            ),
          )
        }),
      )
    }),
    html.ul(
      Array.map(reading.limitations, (limitation) => {
        return html.li(limitation)
      }),
    ),
  )
}

/** Static contract reading. No RPC client, transport or request handler is mounted. */
export const RpcView = <Message>(
  html: Html.H<Message>,
  props: { readonly document: Document; readonly content: RpcContent },
) => {
  const { content, document } = props

  return html.div.class("stato-api").children(
    html.p
      .class("stato-reference-side")
      .children(
        html.span("Effect RPC"),
        html.strong("OpenRPC 1.3.2"),
        html.span(`Version ${content.version}`),
      ),
    html.div
      .class("stato-api-actions")
      .children(
        html.a.attr("href", href(document, content.download)).children("Download OpenRPC JSON"),
        content.guide &&
          html.a.attr("href", href(document, content.guide)).children("Read the guide"),
      ),
    Array.map(content.methods, (method) => {
      return html.section.class("stato-api-operation").children(
        html.h2
          .attrs({ id: method.id, "aria-label": method.name })
          .children(method.name, SectionLink(html, { id: method.id, text: method.name })),
        method.deprecated && html.p.class("stato-reference-note").children("Deprecated"),
        method.summary && html.p.class("stato-lead").children(method.summary),
        method.description && html.p(method.description),
        html.p
          .class("stato-reference-caption")
          .children(`Parameters: ${method.parameterStructure}`),
        method.links.length > 0 &&
          html.p.class("stato-reference-links").children(
            Array.map(method.links, (link) => {
              return html.a.attr("href", href(document, link.target)).children(link.label)
            }),
          ),
        Array.map(method.contracts, (contract) => {
          return html.section
            .class("stato-rpc-contract")
            .children(
              html.h3
                .attrs({ id: contract.id, "aria-label": contract.label })
                .children(
                  contract.label,
                  SectionLink(html, { id: contract.id, text: contract.label }),
                ),
              ContractReading(html, contract.reading),
            )
        }),
        html.details
          .class("stato-rpc-wire")
          .children(
            html.summary("Canonical JSON contract"),
            html.pre
              .attrs({ tabindex: "0", role: "group", "aria-label": "Canonical JSON contract" })
              .children(html.code(method.wire)),
          ),
      )
    }),
    html.div.class("stato-reference-note").children(
      html.ul(
        Array.map(content.limitations, (limitation) => {
          return html.li(limitation)
        }),
      ),
    ),
  )
}
