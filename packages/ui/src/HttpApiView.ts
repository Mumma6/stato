import type { Document, HttpApiContent, HttpApiOperation } from "@stato/core"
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

const ReferenceLinks = <M>(
  html: Html.H<M>,
  document: Document,
  links: ReadonlyArray<{ readonly label: string; readonly target: string }>,
) => {
  return html.p.class("stato-reference-links").children(
    Array.map(links, (link) => {
      return html.a.attr("href", href(document, link.target)).children(link.label)
    }),
  )
}

const Media = <M>(html: Html.H<M>, entries: HttpApiOperation["request"]) => {
  return Array.map(entries, (entry) => {
    return html.div
      .class("stato-api-media")
      .children(
        html.p.class("stato-reference-caption").children(entry.contentType),
        html.pre
          .attrs({ tabindex: "0", role: "group", "aria-label": `${entry.contentType} schema` })
          .children(html.code(entry.schema)),
      )
  })
}

/** Static contract reading remains complete beside explicitly selected browser controls. */
export const HttpApiView = <M>(
  html: Html.H<M>,
  props: {
    readonly content: HttpApiContent
    readonly document: Document
    readonly explorers: ReadonlyArray<string>
  },
) => {
  const { content, document } = props

  return html.div.class("stato-api").children(
    html.p
      .class("stato-reference-side")
      .children(
        html.span("Effect HttpApi"),
        html.strong("OpenAPI 3.1"),
        html.span(`Version ${content.version}`),
      ),
    content.description && html.p(content.description),
    html.div
      .class("stato-api-actions")
      .children(
        html.a.attr("href", href(document, content.download)).children("Download OpenAPI JSON"),
        content.guide &&
          html.a.attr("href", href(document, content.guide)).children("Read the guide"),
      ),
    Array.map(content.operations, (operation) => {
      return html.section.class("stato-api-operation").children(
        html.h2
          .attrs({ id: operation.id, "aria-label": `${operation.method} ${operation.path}` })
          .children(
            html.span.class("stato-api-method").children(operation.method),
            " ",
            html.code(operation.path),
            SectionLink(html, { id: operation.id, text: `${operation.method} ${operation.path}` }),
          ),
        operation.summary && html.p.class("stato-api-summary").children(operation.summary),
        html.p
          .class("stato-reference-source")
          .children(Array.join(operation.groups, " / "), " · ", html.code(operation.operationId)),
        operation.deprecated && html.p.class("stato-draft").children("Deprecated operation"),
        operation.description && html.p(operation.description),
        operation.parameters.length > 0 &&
          html.div.class("stato-reference-fields").children(
            html.p.class("stato-reference-caption").children("Parameters"),
            Array.map(operation.parameters, (parameter) => {
              return html.div.class("stato-reference-field").children(
                html.div
                  .class("stato-reference-field-header")
                  .children(
                    html.code(parameter.name),
                    html.span(
                      `${parameter.location} · ${parameter.required ? "Required" : "Optional"}`,
                    ),
                  ),
                parameter.description && html.p(parameter.description),
                html.pre
                  .attrs({
                    tabindex: "0",
                    role: "group",
                    "aria-label": `${parameter.name} schema`,
                  })
                  .children(html.code(parameter.schema)),
              )
            }),
          ),
        operation.request.length > 0 &&
          html.div.children(
            html.p
              .class("stato-api-label")
              .children(
                operation.requestRequired ? "Request body · Required" : "Request body · Optional",
              ),
            Media(html, operation.request),
          ),
        html.div.class("stato-api-responses").children(
          html.p.class("stato-api-label").children("Responses"),
          Array.map(operation.responses, (response) => {
            return html.div
              .class("stato-api-response")
              .children(
                html.p
                  .class("stato-api-response-title")
                  .children(html.code(response.status), " ", response.description),
                response.content.length > 0
                  ? Media(html, response.content)
                  : html.p.class("stato-reference-note").children("No response body declared."),
                response.headers !== "{}" &&
                  html.div.children(
                    html.p("Response headers"),
                    html.pre
                      .attrs({ tabindex: "0", role: "group", "aria-label": "Response headers" })
                      .children(html.code(response.headers)),
                  ),
              )
          }),
        ),
        html.div.children(
          html.p.class("stato-api-label").children("Authentication"),
          operation.security === "[]"
            ? html.p
                .class("stato-reference-note")
                .children("No authentication requirement declared.")
            : html.pre
                .attrs({ tabindex: "0", role: "group", "aria-label": "Operation security" })
                .children(html.code(operation.security)),
        ),
        operation.links.length > 0 && ReferenceLinks(html, document, operation.links),
        Array.contains(props.explorers, operation.operationId) &&
          html.div
            .attrs({
              "data-stato-http-api": document.reference ?? "",
              "data-stato-operation": operation.operationId,
            })
            .children(
              html.p
                .class("stato-reference-note")
                .children("Interactive requests require JavaScript and content enhancement."),
            ),
      )
    }),
    content.securitySchemes !== "{}" &&
      html.aside
        .class("stato-reference-limits")
        .children(
          html.strong("Declared security schemes"),
          html.pre
            .attrs({ tabindex: "0", role: "group", "aria-label": "Security schemes" })
            .children(html.code(content.securitySchemes)),
        ),
    Array.map(content.schemas, (schema) => {
      return html.section.children(
        html.h2
          .attrs({ id: schema.id, "aria-label": `${schema.name} schema` })
          .children(
            `${schema.name} schema`,
            SectionLink(html, { id: schema.id, text: `${schema.name} schema` }),
          ),
        html.p
          .class("stato-reference-note")
          .children("JSON Schema on the wire, as generated by Effect."),
        html.pre
          .attrs({ tabindex: "0", role: "group", "aria-label": "Schema definition" })
          .children(html.code(schema.schema)),
        ReferenceLinks(html, document, schema.links),
      )
    }),
    html.aside.class("stato-reference-limits").children(
      html.strong("Contract boundaries"),
      html.ul(
        Array.map(content.limitations, (limit) => {
          return html.li(limit)
        }),
      ),
    ),
    html.p.class("stato-reference-source").children("Definition: ", html.code(document.source)),
  )
}
