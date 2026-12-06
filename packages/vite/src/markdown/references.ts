import type {
  Document,
  HttpApiContent,
  HttpApiOperation,
  HttpApiWireReading,
  ReferenceContent,
  RpcContent,
} from "@stato/core"
import type { BlockContent, PhrasingContent } from "mdast"
import { bullets, code, destination, heading, line, link, paragraph, text } from "./nodes.js"

const prose = (value: string) => {
  return value ? [paragraph(value)] : []
}

const links = (
  document: Document,
  entries: ReadonlyArray<{ readonly label: string; readonly target: string }>,
) => {
  return entries.map((entry) => {
    return line(link(entry.label, destination(document, entry.target)))
  })
}

export const schemaBlocks = (
  reading: ReferenceContent,
  document: Document,
  embedded = false,
  rpc = false,
): BlockContent[] => {
  const targets = (items: ReadonlyArray<string>) => {
    return rpc
      ? []
      : links(
          document,
          items.map((target) => {
            const title =
              document.headings.find((item) => {
                return item.id === target.slice(1)
              })?.text ?? target
            return { label: title, target }
          }),
        )
  }
  return [
    paragraph(
      reading.side === "encoded" ? "Encoded representation" : "Decoded type representation",
    ),
    paragraph(
      "A required field must be present when its containing object is supplied. The decoder applies the Schema’s full validation rules at runtime.",
    ),
    ...reading.sections.flatMap((section): BlockContent[] => {
      return [
        heading(embedded ? 4 : 2, section.title),
        code(section.type),
        ...prose(section.description),
        ...bullets(section.constraints),
        ...targets(section.targets),
        ...section.fields.flatMap((field): BlockContent[] => {
          return [
            line(
              { type: "inlineCode", value: field.name },
              text(field.required ? " · Required" : " · Optional"),
            ),
            code(field.type),
            ...prose(field.description),
            ...bullets(field.constraints),
            ...targets(field.targets),
          ]
        }),
      ]
    }),
    ...bullets(reading.limitations),
    ...(!rpc && reading.guide
      ? links(document, [{ label: "Read the guide", target: reading.guide }])
      : []),
  ]
}

const wire = (
  document: Document,
  value: { readonly schema: string; readonly reading?: HttpApiWireReading },
): BlockContent[] => {
  const typeLabel = (type: HttpApiWireReading): PhrasingContent => {
    return type.target ? link(type.label, destination(document, type.target)) : text(type.label)
  }
  const reading = value.reading
  return [
    ...(reading ? [line(typeLabel(reading))] : []),
    ...(reading?.fields ?? []).flatMap((field) => {
      return [
        line(
          { type: "inlineCode", value: field.name },
          text(field.required ? " · Required · " : " · Optional · "),
          typeLabel(field.type),
        ),
        ...prose(field.description),
      ]
    }),
    code(value.schema, "json"),
  ]
}

const media = (document: Document, entries: HttpApiOperation["request"]) => {
  return entries.flatMap((entry) => {
    return [paragraph(entry.contentType), ...wire(document, entry)]
  })
}

export const httpBlocks = (content: HttpApiContent, document: Document): BlockContent[] => {
  return [
    paragraph(`Effect HttpApi · OpenAPI 3.1 · Version ${content.version}`),
    ...prose(content.description),
    ...links(document, [
      { label: "Download OpenAPI JSON", target: content.download },
      ...(content.guide ? [{ label: "Read the guide", target: content.guide }] : []),
    ]),
    ...content.operations.flatMap((op): BlockContent[] => {
      return [
        heading(2, `${op.method} ${op.path}`),
        ...prose(op.summary),
        paragraph([...op.groups, op.operationId].join(" · ")),
        ...prose(op.deprecated ? "Deprecated operation" : ""),
        ...prose(op.description),
        ...op.parameters.flatMap((param) => {
          return [
            line(
              { type: "inlineCode", value: param.name },
              text(` · ${param.location} · ${param.required ? "Required" : "Optional"}`),
            ),
            ...prose(param.description),
            ...wire(document, param),
          ]
        }),
        ...(op.request.length
          ? [
              heading(3, `Request body · ${op.requestRequired ? "Required" : "Optional"}`),
              ...media(document, op.request),
            ]
          : []),
        heading(3, "Responses"),
        ...op.responses.flatMap((response) => {
          return [
            paragraph(`${response.status} ${response.description}`),
            ...(response.content.length
              ? media(document, response.content)
              : [paragraph("No response body declared.")]),
            ...(response.headers !== "{}"
              ? [paragraph("Response headers"), code(response.headers, "json")]
              : []),
          ]
        }),
        heading(3, "Authentication"),
        op.security === "[]"
          ? paragraph("No authentication requirement declared.")
          : code(op.security, "json"),
        ...links(document, op.links),
      ]
    }),
    ...(content.securitySchemes !== "{}"
      ? [heading(2, "Declared security schemes"), code(content.securitySchemes, "json")]
      : []),
    ...content.schemas.flatMap((schema) => {
      return [
        heading(2, `${schema.name} schema`),
        ...wire(document, schema),
        ...links(document, schema.links),
      ]
    }),
    ...bullets(content.limitations),
  ]
}

export const rpcBlocks = (content: RpcContent, document: Document): BlockContent[] => {
  return [
    paragraph(`Effect RPC · OpenRPC 1.3.2 · Version ${content.version}`),
    ...links(document, [
      { label: "Download OpenRPC JSON", target: content.download },
      ...(content.guide ? [{ label: "Read the guide", target: content.guide }] : []),
    ]),
    ...content.methods.flatMap((method): BlockContent[] => {
      return [
        heading(2, method.name),
        ...prose(method.deprecated ? "Deprecated" : ""),
        ...prose(method.summary),
        ...prose(method.description),
        paragraph(`Parameters: ${method.parameterStructure}`),
        ...links(document, method.links),
        ...method.contracts.flatMap((contract) => {
          return [
            heading(3, contract.label),
            ...schemaBlocks(contract.reading, document, true, true),
          ]
        }),
        paragraph("Canonical JSON contract"),
        code(method.wire, "json"),
      ]
    }),
    ...bullets(content.limitations),
  ]
}
