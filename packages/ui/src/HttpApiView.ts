import type { Document, HttpApiContent, HttpApiOperation } from "@stato/core"
import {
  type EnhancementMessages,
  englishReferenceMessages,
  type ReferenceMessages,
  readerMessage,
} from "@stato/core"
import { Array, Option } from "effect"
import type { Html } from "effect/ui/html"
import { HttpApiWireView } from "./HttpApiWireView.js"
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

const Media = <M>(
  html: Html.H<M>,
  entries: HttpApiOperation["request"],
  linkTo: (target: string) => string | undefined,
  labels: ReferenceMessages,
) => {
  return Array.map(entries, (entry) => {
    return html.div
      .class("stato-api-media")
      .children(
        html.p.class("stato-reference-caption").children(entry.contentType),
        HttpApiWireView(
          html,
          entry,
          readerMessage(labels.schemaTitle, "name", entry.contentType),
          linkTo,
          labels,
        ),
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
    readonly labels?: ReferenceMessages
    readonly enhancements?: EnhancementMessages
  },
) => {
  const labels = props.labels ?? englishReferenceMessages
  const { content, document } = props
  const linkTo = (target: string) => {
    return href(document, target)
  }

  return html.div.class("stato-api").children(
    html.p
      .class("stato-reference-side")
      .children(
        html.span(content.imported ? labels.importedContract : "Effect HttpApi"),
        html.strong("OpenAPI 3.1"),
        html.span(readerMessage(labels.version, "version", content.version)),
      ),
    content.description && html.p(content.description),
    html.div
      .class("stato-api-actions")
      .children(
        html.a.attr("href", href(document, content.download)).children(labels.downloadOpenApi),
        content.guide &&
          html.a.attr("href", href(document, content.guide)).children(labels.readGuide),
      ),
    Array.map(content.operations, (operation) => {
      return html.section.class("stato-api-operation").children(
        html.h2
          .attrs({ id: operation.id, "aria-label": `${operation.method} ${operation.path}` })
          .children(
            html.span.class("stato-api-method").children(operation.method),
            " ",
            html.code(operation.path),
            SectionLink(
              html,
              { id: operation.id, text: `${operation.method} ${operation.path}` },
              props.enhancements,
            ),
          ),
        operation.summary && html.p.class("stato-api-summary").children(operation.summary),
        html.p
          .class("stato-reference-source")
          .children(Array.join(operation.groups, " / "), " · ", html.code(operation.operationId)),
        operation.deprecated && html.p.class("stato-draft").children(labels.deprecatedOperation),
        operation.description && html.p(operation.description),
        operation.parameters.length > 0 &&
          html.div.class("stato-reference-fields").children(
            html.p.class("stato-reference-caption").children(labels.parameters),
            Array.map(operation.parameters, (parameter) => {
              return html.div
                .class("stato-reference-field")
                .children(
                  html.div
                    .class("stato-reference-field-header")
                    .children(
                      html.code(parameter.name),
                      html.span(
                        `${parameter.location} · ${parameter.required ? labels.required : labels.optional}`,
                      ),
                    ),
                  parameter.description && html.p(parameter.description),
                  HttpApiWireView(
                    html,
                    parameter,
                    readerMessage(labels.schemaTitle, "name", parameter.name),
                    linkTo,
                    labels,
                  ),
                )
            }),
          ),
        operation.request.length > 0 &&
          html.div.children(
            html.p
              .class("stato-api-label")
              .children(
                `${labels.requestBody} · ${operation.requestRequired ? labels.required : labels.optional}`,
              ),
            Media(html, operation.request, linkTo, labels),
          ),
        html.div.class("stato-api-responses").children(
          html.p.class("stato-api-label").children(labels.responses),
          Array.map(operation.responses, (response) => {
            return html.div
              .class("stato-api-response")
              .children(
                html.p
                  .class("stato-api-response-title")
                  .children(html.code(response.status), " ", response.description),
                response.content.length > 0
                  ? Media(html, response.content, linkTo, labels)
                  : html.p.class("stato-reference-note").children(labels.noResponseBody),
                response.headers !== "{}" &&
                  html.div.children(
                    html.p(labels.responseHeaders),
                    html.pre
                      .attrs({ tabindex: "0", role: "group", "aria-label": labels.responseHeaders })
                      .children(html.code(response.headers)),
                  ),
              )
          }),
        ),
        html.div.children(
          html.p.class("stato-api-label").children(labels.authentication),
          operation.security === "[]"
            ? html.p.class("stato-reference-note").children(labels.noAuthentication)
            : html.pre
                .attrs({ tabindex: "0", role: "group", "aria-label": labels.operationSecurity })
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
              html.p.class("stato-reference-note").children(labels.httpInteractiveFallback),
            ),
      )
    }),
    content.securitySchemes !== "{}" &&
      html.aside
        .class("stato-reference-limits")
        .children(
          html.strong(labels.declaredSchemes),
          html.pre
            .attrs({ tabindex: "0", role: "group", "aria-label": labels.securitySchemes })
            .children(html.code(content.securitySchemes)),
        ),
    Array.map(content.schemas, (schema) => {
      return html.section.children(
        html.h2
          .attrs({
            id: schema.id,
            "aria-label": readerMessage(labels.schemaTitle, "name", schema.name),
          })
          .children(
            readerMessage(labels.schemaTitle, "name", schema.name),
            SectionLink(
              html,
              { id: schema.id, text: readerMessage(labels.schemaTitle, "name", schema.name) },
              props.enhancements,
            ),
          ),
        html.p
          .class("stato-reference-note")
          .children(content.imported ? labels.importedWire : labels.effectWire),
        HttpApiWireView(html, schema, labels.pureSchema, linkTo, labels),
        ReferenceLinks(html, document, schema.links),
      )
    }),
    html.aside.class("stato-reference-limits").children(
      html.strong(labels.boundaries),
      html.ul(
        Array.map(content.limitations, (limit) => {
          return html.li(limit)
        }),
      ),
    ),
    !document.referenceSources &&
      html.p
        .class("stato-reference-source")
        .children(`${labels.definition}: `, html.code(document.source)),
  )
}
