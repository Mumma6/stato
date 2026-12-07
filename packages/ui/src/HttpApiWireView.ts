import type { HttpApiWireReading } from "@stato/core"
import { englishReferenceMessages, type ReferenceMessages, readerMessage } from "@stato/core"
import { Array } from "effect"
import type { Html } from "effect/ui/html"

export const HttpApiWireView = <M>(
  html: Html.H<M>,
  schema: { readonly schema: string; readonly reading?: HttpApiWireReading },
  label: string,
  href: (target: string) => string | undefined,
  labels: ReferenceMessages = englishReferenceMessages,
) => {
  const raw = html.pre
    .attrs({ tabindex: "0", role: "group", "aria-label": label })
    .children(html.code(schema.schema))
  const reading = schema.reading

  if (!reading) {
    return raw
  }

  const typeLabel = (type: Pick<HttpApiWireReading, "label" | "target">) => {
    return type.target ? html.a.attr("href", href(type.target)).children(type.label) : type.label
  }

  return html.div.class("stato-wire-reading").children(
    html.p.children(typeLabel(reading)),
    reading.fields &&
      reading.fields.length > 0 &&
      html.dl.class("stato-wire-fields").children(
        Array.map(reading.fields, (field) => {
          return html.div.children(
            html.dt.children(html.code(field.name)),
            html.dd.children(
              html.span.children(field.required ? labels.required : labels.optional),
              " · ",
              typeLabel(field.type),
              field.description && html.p(field.description),
            ),
          )
        }),
      ),
    html.details.children(html.summary(readerMessage(labels.viewWireJson, "name", label)), raw),
  )
}
