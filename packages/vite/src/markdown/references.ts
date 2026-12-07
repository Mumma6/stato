import type {
  Document,
  HttpApiContent,
  HttpApiOperation,
  HttpApiWireReading,
  ReferenceContent,
  RpcContent,
} from "@stato/core"
import {
  englishReferenceMessages,
  type ReferenceMessages,
  readerMessage,
  rpcContractLabel,
  schemaSectionLabel,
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
  labels = englishReferenceMessages,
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
    paragraph(reading.side === "encoded" ? labels.encoded : labels.decoded),
    paragraph(labels.requiredExplanation),
    ...reading.sections.flatMap((section, index): BlockContent[] => {
      return [
        heading(embedded ? 4 : 2, schemaSectionLabel(section.title, index, labels)),
        code(section.type),
        ...prose(section.description),
        ...bullets(section.constraints),
        ...targets(section.targets),
        ...section.fields.flatMap((field): BlockContent[] => {
          return [
            line(
              { type: "inlineCode", value: field.name },
              text(` · ${field.required ? labels.required : labels.optional}`),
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
      ? links(document, [{ label: labels.readGuide, target: reading.guide }])
      : []),
  ]
}

const wire = (
  document: Document,
  value: { readonly schema: string; readonly reading?: HttpApiWireReading },
  labels: ReferenceMessages,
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
          text(` · ${field.required ? labels.required : labels.optional} · `),
          typeLabel(field.type),
        ),
        ...prose(field.description),
      ]
    }),
    code(value.schema, "json"),
  ]
}

const media = (
  document: Document,
  entries: HttpApiOperation["request"],
  labels: ReferenceMessages,
) => {
  return entries.flatMap((entry) => {
    return [paragraph(entry.contentType), ...wire(document, entry, labels)]
  })
}

export const httpBlocks = (
  content: HttpApiContent,
  document: Document,
  labels = englishReferenceMessages,
): BlockContent[] => {
  return [
    paragraph(
      `${content.imported ? labels.importedContract : "Effect HttpApi"} · OpenAPI 3.1 · ${readerMessage(labels.version, "version", content.version)}`,
    ),
    ...prose(content.description),
    ...links(document, [
      { label: labels.downloadOpenApi, target: content.download },
      ...(content.guide ? [{ label: labels.readGuide, target: content.guide }] : []),
    ]),
    ...content.operations.flatMap((op): BlockContent[] => {
      return [
        heading(2, `${op.method} ${op.path}`),
        ...prose(op.summary),
        paragraph([...op.groups, op.operationId].join(" · ")),
        ...prose(op.deprecated ? labels.deprecatedOperation : ""),
        ...prose(op.description),
        ...op.parameters.flatMap((param) => {
          return [
            line(
              { type: "inlineCode", value: param.name },
              text(` · ${param.location} · ${param.required ? labels.required : labels.optional}`),
            ),
            ...prose(param.description),
            ...wire(document, param, labels),
          ]
        }),
        ...(op.request.length
          ? [
              heading(
                3,
                `${labels.requestBody} · ${op.requestRequired ? labels.required : labels.optional}`,
              ),
              ...media(document, op.request, labels),
            ]
          : []),
        heading(3, labels.responses),
        ...op.responses.flatMap((response) => {
          return [
            paragraph(`${response.status} ${response.description}`),
            ...(response.content.length
              ? media(document, response.content, labels)
              : [paragraph(labels.noResponseBody)]),
            ...(response.headers !== "{}"
              ? [paragraph(labels.responseHeaders), code(response.headers, "json")]
              : []),
          ]
        }),
        heading(3, labels.authentication),
        op.security === "[]" ? paragraph(labels.noAuthentication) : code(op.security, "json"),
        ...links(document, op.links),
      ]
    }),
    ...(content.securitySchemes !== "{}"
      ? [heading(2, labels.declaredSchemes), code(content.securitySchemes, "json")]
      : []),
    ...content.schemas.flatMap((schema) => {
      return [
        heading(2, readerMessage(labels.schemaTitle, "name", schema.name)),
        ...wire(document, schema, labels),
        ...links(document, schema.links),
      ]
    }),
    ...bullets(content.limitations),
  ]
}

export const rpcBlocks = (
  content: RpcContent,
  document: Document,
  labels = englishReferenceMessages,
): BlockContent[] => {
  return [
    paragraph(
      `Effect RPC · OpenRPC 1.3.2 · ${readerMessage(labels.version, "version", content.version)}`,
    ),
    ...links(document, [
      { label: labels.downloadOpenRpc, target: content.download },
      ...(content.guide ? [{ label: labels.readGuide, target: content.guide }] : []),
    ]),
    ...content.methods.flatMap((method): BlockContent[] => {
      return [
        heading(2, method.name),
        ...prose(method.deprecated ? labels.deprecated : ""),
        ...prose(method.summary),
        ...prose(method.description),
        paragraph(`${labels.parameters}: ${method.parameterStructure}`),
        ...links(document, method.links),
        ...method.contracts.flatMap((contract) => {
          return [
            heading(3, rpcContractLabel(contract.label, labels)),
            ...schemaBlocks(contract.reading, document, true, true, labels),
          ]
        }),
        paragraph(labels.canonicalJson),
        code(method.wire, "json"),
      ]
    }),
    ...bullets(content.limitations),
  ]
}
