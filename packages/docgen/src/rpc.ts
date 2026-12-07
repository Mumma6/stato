import { allocateHeadings, type Document, RpcContent, referenceIdentity } from "@stato/core"
import { Array, Effect, Option, Order, Record, Result, Schema } from "effect"
import { OpenRpc, Rpc, RpcGroup, RpcSchema } from "effect/rpc"
import { componentRefs, json } from "./HttpApiWire.js"
import { referenceIdentifiers } from "./ReferenceIdentities.js"
import { rpcSchemaIdentifiers, rpcWireSlot } from "./RpcCatalog.js"
import { RpcDefinition, RpcReferenceError } from "./RpcDefinition.js"
import type { SchemaDefinition } from "./SchemaDefinition.js"
import { generateSchemaReference } from "./SchemaReference.js"

export { RpcDefinition, RpcReferenceError } from "./RpcDefinition.js"

/** Official OpenRPC supplies wire facts and the selected definitions supply structural readings. */
export const generateRpcReference = Effect.fn("stato.generateRpcReference")(function* (
  source: string,
  input: unknown,
  schemas: ReadonlyArray<SchemaDefinition> = [],
  includeCatalog = false,
) {
  const failure = (cause: unknown) => {
    return new RpcReferenceError({
      source,
      detail: cause instanceof Error ? cause.message : String(cause),
    })
  }
  const definition = yield* Schema.decodeUnknownEffect(RpcDefinition)(input).pipe(
    Effect.mapError(failure),
  )
  const provenance = `${source}#${definition.name}`
  const group = RpcGroup.make(
    ...Array.fromIterable(definition.group.requests.values()),
  ).annotateMerge(definition.group.annotations)
  const spec = yield* Effect.try({
    try: () => {
      return OpenRpc.fromRpcGroup(group, {
        info: { title: definition.title, version: definition.version },
      })
    },
    catch: failure,
  })
  const methods = Array.sort(
    spec.methods,
    Order.mapInput(Order.String, (method: OpenRpc.OpenRPCMethod) => {
      return method.name
    }),
  )
  const identified = yield* Effect.try({
    try: () => {
      return Array.flatMap(schemas, (selection) => {
        return Array.map(referenceIdentifiers(selection), (identifier) => {
          return { identifier, selection }
        })
      })
    },
    catch: failure,
  })
  const duplicate = Array.findFirst(identified, (entry) => {
    return (
      Array.filter(identified, (other) => {
        return other.identifier === entry.identifier
      }).length > 1
    )
  })

  if (Option.isSome(duplicate)) {
    return yield* failure(
      `Schema identifier ${duplicate.value.identifier} is selected more than once.`,
    )
  }

  const headings = allocateHeadings(
    Array.flatMap(methods, (method) => {
      return [
        { text: method.name, level: 2 },
        ...Array.map(["Payload", "Success", "Error"], (label) => {
          return { text: `${method.name} ${label}`, level: 3 }
        }),
      ]
    }),
  )
  const projected = yield* Effect.forEach(methods, (method, index) => {
    return Effect.gen(function* () {
      const request = Option.fromUndefinedOr(group.requests.get(method.name))

      if (Option.isNone(request)) {
        return yield* failure(`Missing RPC definition for ${method.name}.`)
      }

      const rpc = request.value
      const stream = RpcSchema.isStreamSchema(rpc.successSchema) ? rpc.successSchema : undefined
      const error = yield* Effect.try({
        try: () => {
          return Rpc.exitSchema(rpc).error
        },
        catch: failure,
      })
      const contractInputs = [
        { role: "rpc-payload", label: "Payload", schema: rpc.payloadSchema },
        {
          role: stream === undefined ? "rpc-result" : "rpc-stream-item",
          label: stream === undefined ? "Success" : "Success stream item",
          schema: stream?.success ?? rpc.successSchema,
        },
        { role: "rpc-error", label: "Error (including middleware)", schema: error },
      ] as const
      const contracts = yield* Effect.forEach(contractInputs, (contract, contractIndex) => {
        return generateSchemaReference(provenance, {
          name: `${method.name}:${contract.label}`,
          title: contract.label,
          route: definition.route,
          schema: contract.schema,
        }).pipe(
          Effect.map(({ reference }) => {
            return {
              id: Option.getOrThrow(Array.get(headings, index * 4 + contractIndex + 1)).id,
              label: contract.label,
              reading: reference,
            }
          }),
          Effect.mapError(failure),
        )
      })
      const contractIdentifiers = Array.flatMap(
        [rpc.payloadSchema, stream?.success ?? rpc.successSchema, error],
        (schema) => {
          return Result.try(() => {
            return Record.keys(Schema.toJsonSchemaDocument(schema).definitions)
          }).pipe(
            Result.getOrElse(() => {
              // Opaque errors may still have structural reading without portable JSON identities.
              return []
            }),
          )
        },
      )
      const links = Array.flatMap(
        Array.dedupe([...componentRefs(method), ...contractIdentifiers]),
        (identifier) => {
          return Array.flatMap(identified, ({ identifier: selected, selection }) => {
            return identifier === selected
              ? [
                  {
                    label: selection.title ?? selection.name,
                    target: `@ref/${referenceIdentity("schema", selection.name)}`,
                  },
                ]
              : []
          })
        },
      )

      const reading = {
        id: Option.getOrThrow(Array.get(headings, index * 4)).id,
        name: method.name,
        summary: method.summary ?? "",
        description: method.description ?? "",
        deprecated: method.deprecated ?? false,
        parameterStructure: method.paramStructure,
        wire: json(method),
        contracts,
        links: Array.dedupeWith(links, (left, right) => {
          return left.target === right.target
        }),
      }

      if (!includeCatalog) {
        return { reading }
      }

      const pointer = `/methods/${spec.methods.indexOf(method)}`
      const extension = method["x-effect-stream"]

      return {
        reading,
        catalog: {
          name: method.name,
          anchor: reading.id,
          pointer,
          parameterStructure: method.paramStructure,
          stream: stream !== undefined,
          combinedErrors: rpc.middlewares.size > 0,
          ...(extension === undefined ? {} : { streamExtension: json(extension) }),
          ...(method.errors === undefined ? {} : { wireErrors: json(method.errors) }),
          slots: Array.map(contractInputs, (slot, index) => {
            const contract = Option.getOrThrow(Array.get(contracts, index))
            const identities = rpcSchemaIdentifiers(slot.schema)

            return {
              role: slot.role,
              anchor: contract.id,
              structuralType: contract.reading.sections[0]?.type ?? "unknown",
              targets: Array.map(identities, (identifier) => {
                const named = Option.getOrUndefined(
                  Array.findFirst(identified, (entry) => {
                    return entry.identifier === identifier
                  }),
                )

                return named === undefined
                  ? { identifier }
                  : { identifier, selection: named.selection.name }
              }),
              ...rpcWireSlot(method, slot.role, pointer),
            }
          }),
        },
      }
    })
  })
  const reading = Array.map(projected, ({ reading }) => {
    return reading
  })
  const download = `${definition.route}openrpc.json`
  const content = new RpcContent({
    version: definition.version,
    download,
    ...(definition.guide === undefined ? {} : { guide: definition.guide }),
    methods: reading,
    limitations: [
      "OpenRPC 1.3.2 describes Effect's canonical JSON codec, including its stream extensions. Generic JSON-RPC clients do not automatically support Effect streams.",
      "Structural Schema reading does not reproduce runtime validation. OpenRPC JSON may omit error codes/messages that are not declared as literals; the structural error section retains declared and middleware errors.",
      "No handlers, decoders, middleware or production Layers are executed. Imports and lazy schema constructors still run trusted definition code. Defects and interruption are protocol concerns, not a complete list of application errors.",
    ],
  })
  const searchText = new Map(
    Array.flatMap(reading, (method) => {
      return [
        [method.id, [method.summary, method.description].join(" ")] as const,
        ...Array.map(method.contracts, (contract) => {
          return [
            contract.id,
            Array.flatMap(contract.reading.sections, (section) => {
              return [
                section.type,
                section.description,
                ...Array.map(section.fields, (field) => {
                  return `${field.name} ${field.type} ${field.description}`
                }),
              ]
            }).join(" "),
          ] as const
        }),
      ]
    }),
  )
  const document: Document = {
    id: `rpc:${provenance}`,
    reference: referenceIdentity("rpc", definition.name),
    source: provenance,
    route: definition.route,
    ...(definition.referenceSources === undefined
      ? {}
      : { referenceSources: definition.referenceSources }),
    metadata: {
      title: definition.title,
      ...(definition.description === undefined ? {} : { description: definition.description }),
      ...(definition.socialImage === undefined ? {} : { socialImage: definition.socialImage }),
      ...(definition.draft === undefined ? {} : { draft: definition.draft }),
      ...(definition.order === undefined ? {} : { order: definition.order }),
    },
    headings: Array.map(headings, (heading) => {
      return { ...heading, searchText: searchText.get(heading.id) ?? "" }
    }),
    links: [
      { target: download, image: false },
      ...(definition.guide === undefined ? [] : [{ target: definition.guide, image: false }]),
      ...Array.flatMap(reading, (method) => {
        return Array.map(method.links, ({ target }) => {
          return { target, image: false }
        })
      }),
    ],
    text: Array.join(
      [
        definition.title,
        ...Array.flatMap(reading, (method) => {
          return [
            method.name,
            method.summary,
            method.description,
            method.wire,
            ...Array.flatMap(method.contracts, (contract) => {
              return Array.flatMap(contract.reading.sections, (section) => {
                return [
                  section.type,
                  section.description,
                  ...Array.map(section.fields, (field) => {
                    return `${field.name} ${field.type} ${field.description}`
                  }),
                ]
              })
            }),
          ]
        }),
      ],
      "\n",
    ),
  }

  return {
    document,
    content,
    ...(includeCatalog
      ? {
          catalog: {
            documentId: document.id,
            name: definition.name,
            download,
            methods: Array.flatMap(projected, ({ catalog }) => {
              return catalog === undefined ? [] : [catalog]
            }),
          },
        }
      : {}),
    resource: {
      fileName: download.slice(1),
      content: json(spec),
      contentType: "application/json; charset=utf-8",
    },
  }
})
