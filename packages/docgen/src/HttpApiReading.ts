import {
  allocateHeadings,
  type Document,
  type HttpApiContent,
  referenceIdentity,
} from "@stato/core"
import { wireArtifactDigest } from "@stato/core/contract-impact"
import type { OpenApiEvidence } from "@stato/core/declaration-catalog"
import { Array, HashMap, Option, Order, Record } from "effect"
import { wireSlots } from "./HttpApiCatalog.js"
import { type HttpApiDefinition, HttpApiReferenceError } from "./HttpApiDefinition.js"
import { httpApiOperations } from "./HttpApiOperations.js"
import { componentRefs, describeWireSchema, json, media } from "./HttpApiWire.js"
import type { WireSpec } from "./OpenApiReadingSpec.js"
import { referenceIdentifiers } from "./ReferenceIdentities.js"
import { type SchemaDefinition, schemaRoute } from "./SchemaDefinition.js"

const stableAnchor = (prefix: string, id: string) => {
  return `${prefix}-${Array.map([...id], (character) => {
    return /^[a-z0-9-]$/u.test(character)
      ? character
      : `_${character.codePointAt(0)?.toString(16)}_`
  }).join("")}`
}

const operationSearchText = (operation: HttpApiContent["operations"][number]) => {
  return [
    operation.operationId,
    operation.method,
    operation.path,
    operation.summary,
    operation.description,
    ...Array.flatMap(operation.parameters, (parameter) => {
      return [parameter.name, parameter.description, parameter.schema]
    }),
    ...Array.map(operation.responses, (response) => {
      return `${response.status} ${response.description}`
    }),
  ]
}

export const readHttpApi = (
  spec: WireSpec,
  definition: Omit<HttpApiDefinition, "api">,
  provenance: string,
  schemas: ReadonlyArray<SchemaDefinition>,
  includeCatalog: boolean,
  origin: OpenApiEvidence["origin"],
  options: {
    readonly artifact?: string
    readonly imported?: boolean
    readonly sourceFile?: string
  } = {},
) => {
  const operations = httpApiOperations(spec, provenance)

  const components = Array.sort(
    Record.toEntries(spec.components?.schemas ?? {}),
    Order.mapInput(Order.String, ([name]: readonly [string, unknown]) => {
      return name
    }),
  )

  const allocated = allocateHeadings([
    ...Array.map(operations, ({ method, path }) => {
      return { text: `${method} ${path}`, level: 2 }
    }),
    ...Array.map(components, ([name]) => {
      return { text: `${name} schema`, level: 2 }
    }),
  ])

  const headings = Array.map(allocated, (heading, index) => {
    if (!options.imported) {
      return heading
    }

    const operation = operations[index]
    const component = components[index - operations.length]?.[0]
    const id =
      operation === undefined
        ? stableAnchor("component", component ?? heading.id)
        : stableAnchor("operation", operation.operation.operationId)

    return { ...heading, id }
  })

  const componentAnchors = HashMap.fromIterable(
    Array.map(components, ([name], index) => {
      return [name, Option.getOrThrow(Array.get(headings, operations.length + index)).id] as const
    }),
  )

  const identified = Array.flatMap(schemas, (selection) => {
    return Array.map(referenceIdentifiers(selection), (identifier) => {
      return { identifier, selection }
    })
  })

  const ambiguous = Array.findFirst(identified, ({ identifier }) => {
    return (
      Array.filter(identified, (entry) => {
        return entry.identifier === identifier
      }).length > 1
    )
  })

  if (Option.isSome(ambiguous)) {
    throw new HttpApiReferenceError({
      source: provenance,
      cause: `Schema identifier ${ambiguous.value.identifier} is selected more than once. Give linked schemas unique identifiers.`,
    })
  }

  const selected = HashMap.fromIterable(
    Array.map(identified, ({ identifier, selection }) => {
      return [identifier, selection] as const
    }),
  )

  const linksFor = (names: ReadonlyArray<string>) => {
    return Array.flatMap(names, (name) => {
      const anchor = Option.getOrElse(HashMap.get(componentAnchors, name), () => {
        throw new HttpApiReferenceError({
          source: provenance,
          cause: `Unresolved OpenAPI component: ${name}`,
        })
      })

      return [
        { label: `${name} · JSON Schema`, target: `#${anchor}` },
        ...Option.match(HashMap.get(selected, name), {
          onNone: () => {
            return []
          },
          onSome: (selection) => {
            return [
              {
                label: `${selection.title ?? selection.name} · Effect Schema`,
                target: selection.route ?? schemaRoute(selection.name),
              },
            ]
          },
        }),
      ]
    })
  }

  const download = `${definition.route}openapi.json`

  const content: HttpApiContent = {
    ...(options.imported ? { imported: true as const } : {}),
    version: spec.info.version,
    description: spec.info.description ?? "",
    download,
    ...(definition.guide === undefined ? {} : { guide: definition.guide }),
    operations: Array.map(operations, ({ method, path, operation }, index) => {
      return {
        id: Option.getOrThrow(Array.get(headings, index)).id,
        operationId: operation.operationId,
        method,
        path,
        summary: operation.summary ?? "",
        description: operation.description ?? "",
        groups: operation.tags ?? [],
        deprecated: operation.deprecated ?? false,
        security: json(operation.security),
        parameters: Array.map(operation.parameters, (parameter) => {
          return {
            name: parameter.name,
            location: parameter.in,
            required: parameter.required ?? false,
            description: parameter.description ?? "",
            ...describeWireSchema(parameter.schema, componentAnchors),
          }
        }),
        request: media(operation.requestBody?.content ?? {}, componentAnchors),
        requestRequired: operation.requestBody?.required ?? false,
        responses: Array.map(Record.toEntries(operation.responses), ([status, response]) => {
          return {
            status: String(status),
            description: response.description,
            content: media(response.content ?? {}, componentAnchors),
            headers: json(response.headers ?? {}),
          }
        }),
        links: linksFor(componentRefs(operation)),
      }
    }),
    schemas: Array.map(components, ([name, schema]) => {
      return {
        id: Option.getOrThrow(HashMap.get(componentAnchors, name)),
        name,
        ...describeWireSchema(schema, componentAnchors),
        links: linksFor(Array.dedupe([name, ...componentRefs(schema)])),
      }
    }),
    securitySchemes: json(spec.components?.securitySchemes ?? {}),
    limitations: options.imported
      ? [
          "Imported OpenAPI 3.1.0 describes the published wire contract. Effect decoders, application errors and runtime requirements are unavailable.",
          "Static reference only. The original OpenAPI file is available to download.",
        ]
      : [
          "Wire schemas come from Effect's OpenAPI 3.1 conversion. JSON Schema does not reproduce every Effect validation or transformation.",
          "Reference generation does not run handlers, decoders, middleware or production Layers. Interactive requests require separate explicit browser configuration.",
          "Links to selected Effect schemas use declared unique Schema identifiers. Documented schemas and API contracts must use consistent identifiers.",
        ],
  }

  const links = Array.dedupeWith(
    [
      { target: download, image: false },
      ...(definition.guide ? [{ target: definition.guide, image: false }] : []),
      ...Array.map(
        Array.flatMap(content.operations, (operation) => {
          return operation.links
        }),
        (link) => {
          return { target: link.target, image: false }
        },
      ),
      ...Array.map(
        Array.flatMap(content.schemas, (schema) => {
          return schema.links
        }),
        (link) => {
          return { target: link.target, image: false }
        },
      ),
    ],
    (leftLink, rightLink) => {
      return leftLink.target === rightLink.target
    },
  )

  const document: Document = {
    reference: referenceIdentity(options.imported ? "openapi" : "http-api", definition.name),
    id: `http-api:${provenance}`,
    source: provenance,
    route: definition.route,
    ...(definition.referenceSources === undefined
      ? {}
      : { referenceSources: definition.referenceSources }),
    metadata: {
      title: definition.title,
      ...(definition.description === undefined ? {} : { description: definition.description }),
      ...(definition.socialImage === undefined ? {} : { socialImage: definition.socialImage }),
      ...(definition.order === undefined ? {} : { order: definition.order }),
      ...(definition.draft === undefined ? {} : { draft: definition.draft }),
    },
    headings: Array.map(headings, (heading, index) => {
      const operation = content.operations[index]

      if (operation === undefined) {
        return heading
      }

      const endpoint = `${operation.method} ${operation.path}`

      return {
        ...heading,
        searchText: operationSearchText(operation).join(" "),
        declarations: [
          {
            name: operation.operationId,
            detail: [endpoint, operation.summary].filter(Boolean).join(" · "),
          },
          ...Array.map(operation.parameters, (parameter) => {
            return {
              name: parameter.name,
              detail: [
                endpoint,
                parameter.location,
                parameter.required ? "Required" : "Optional",
                parameter.description,
              ]
                .filter(Boolean)
                .join(" · "),
            }
          }),
        ],
      }
    }),
    links,
    text: Array.join(
      [
        definition.title,
        content.description,
        ...Array.flatMap(content.operations, operationSearchText),
        ...Array.flatMap(content.schemas, (schema) => {
          return [schema.name, schema.schema]
        }),
      ],
      "\n",
    ),
  }

  const artifact = options.artifact ?? json(spec)
  const catalog = includeCatalog
    ? {
        documentId: document.id,
        name: definition.name,
        download,
        origin,
        sha256: wireArtifactDigest(artifact),
        ...(options.sourceFile === undefined ? {} : { sourceFile: options.sourceFile }),
        operations: Array.map(
          operations,
          ({ method, path, operation, pointer, parameterPointers }, index) => {
            return {
              anchor: Option.getOrThrow(Array.get(headings, index)).id,
              operationId: operation.operationId,
              method,
              path,
              pointer,
              parameters: Array.map(operation.parameters, ({ name, in: location, required }) => {
                return { name, location, required: required ?? false }
              }),
              slots: wireSlots(operation, pointer, parameterPointers, (identifier) => {
                return Option.getOrUndefined(HashMap.get(selected, identifier))?.name
              }),
            }
          },
        ),
      }
    : undefined

  return {
    document,
    content,
    catalog,
    resource: {
      fileName: download.slice(1),
      content: artifact,
      contentType: "application/json; charset=utf-8",
    },
  }
}
