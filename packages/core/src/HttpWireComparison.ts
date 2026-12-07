import { Array, HashMap, Option, Order, Schema } from "effect"
import {
  type DeclarationCatalog,
  type DeclarationKey,
  declarationRowKey,
  HttpDeclarationEdge,
} from "./DeclarationCatalog.js"
import { wireArtifacts } from "./HttpWireArtifact.js"
import {
  atPointer,
  compareWireSchema,
  structuralJson,
  type WireLocation,
  type WireRule,
} from "./WireSchemaComparison.js"

type Edge = typeof HttpDeclarationEdge.Type
type Evidence = Edge["evidence"][number]
type Snapshot = {
  readonly catalog: typeof DeclarationCatalog.Type
  readonly artifacts: ReadonlyMap<string, string>
}
type Concern =
  | {
      readonly rule: "wire-review"
      readonly effect: "unknown"
      readonly reason: string
      readonly before?: WireLocation
      readonly after?: WireLocation
    }
  | WireRule

const json = Schema.is(Schema.JsonObject)
const decodeWire = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Json))
const slotKey = (edge: Edge) => {
  return JSON.stringify([declarationRowKey(edge.from), edge.role, edge.slot])
}
const sortedEdges = (snapshot: Snapshot, owner: string) => {
  return Array.groupBy(
    Array.filter(Array.filter(snapshot.catalog.edges, Schema.is(HttpDeclarationEdge)), (edge) => {
      return edge.from.package === owner
    }),
    slotKey,
  )
}

const operationAddresses = (snapshot: Snapshot) => {
  return HashMap.fromIterable(
    Array.flatMap(snapshot.catalog.records, ({ key, facts }) => {
      return Array.flatMap(facts, (fact) => {
        return fact.kind === "http-operation"
          ? [[declarationRowKey(key), JSON.stringify([fact.method, fact.path])] as const]
          : []
      })
    }),
  )
}

const schemaBehavior = (snapshot: Snapshot) => {
  return HashMap.fromIterable(
    Array.flatMap(snapshot.catalog.records, ({ key, facts }) => {
      const explicit = facts.some(({ kind }) => {
        return kind === "schema-behavior"
      })
      return explicit ? [[declarationRowKey(key), true] as const] : []
    }),
  )
}

const reason = (detail: string, before?: Evidence, after?: Evidence): Concern => {
  return {
    rule: "wire-review",
    effect: "unknown",
    reason: detail,
    ...(before === undefined ? {} : { before: before.location }),
    ...(after === undefined ? {} : { after: after.location }),
  }
}
type Artifacts = ReturnType<typeof wireArtifacts>

const readWire = (artifacts: Artifacts, edge: Edge, evidence: Evidence) => {
  const file = artifacts.get(evidence.location.path)
  if (file === undefined || file.value.openapi !== "3.1.0") {
    return "A matching OpenAPI 3.1.0 artifact is required."
  }

  if (evidence.location.sha256 === undefined || evidence.location.sha256 !== file.sha256) {
    return "The supplied artifact digest cannot be matched to the catalog evidence."
  }

  const artifact = file.value
  const item = atPointer(artifact, evidence.location.pointer)
  const parameter = edge.slot[0] === "parameter"
  if (
    parameter &&
    (!json(item) ||
      item.in !== edge.slot[1] ||
      item.name !== edge.slot[2] ||
      Object.keys(item).some((key) => {
        return ![
          "name",
          "in",
          "required",
          "schema",
          "description",
          "deprecated",
          "example",
          "examples",
        ].includes(key)
      }))
  ) {
    return "Parameter serialization outside the default rules requires review."
  }

  const wire = parameter && json(item) ? item.schema : item
  const recorded = Option.getOrUndefined(decodeWire(edge.wire))
  if (
    recorded === undefined ||
    wire === undefined ||
    JSON.stringify(structuralJson(wire)) !== JSON.stringify(structuralJson(recorded))
  ) {
    return "The supplied artifact does not match the catalog wire evidence."
  }

  const body = edge.slot[0] === "body"
  const required =
    parameter && json(item)
      ? item.required === true
      : body
        ? (() => {
            const bodyPointer = evidence.location.pointer.split("/content/")[0] ?? ""
            const parent = atPointer(artifact, bodyPointer)

            return json(parent) && parent.required === true
          })()
        : undefined
  if (required !== edge.required) {
    return "The artifact requiredness does not match the catalog wire evidence."
  }

  if (!parameter && edge.direction === "output" && edge.slot.length === 1) {
    if (
      !json(wire) ||
      Object.keys(wire).some((key) => {
        return key !== "description"
      })
    ) {
      return "Response headers, links and response references require review."
    }

    return { kind: "empty" as const }
  }

  if (
    !parameter &&
    (!json(wire) ||
      Object.keys(wire).some((key) => {
        return !["schema", "example", "examples"].includes(key)
      }))
  ) {
    return "Only media slots with a simple JSON Schema are supported."
  }

  const mediaType = edge.slot[1]
  if (
    !parameter &&
    (mediaType === undefined || !/^application\/(?:[a-z0-9.+-]+\+)?json$/iu.test(mediaType))
  ) {
    return "Non-JSON media types require review."
  }

  return {
    kind: "schema" as const,
    artifact,
    value: parameter ? wire : json(wire) ? wire.schema : undefined,
    location: { path: evidence.location.path, pointer: `${evidence.location.pointer}/schema` },
    references: [],
  }
}

const compareSlot = (
  before: Artifacts,
  after: Artifacts,
  old: Edge,
  next: Edge,
  opaque: (edge: Edge) => boolean,
): ReadonlyArray<Concern> => {
  const [a] = old.evidence
  const [b] = next.evidence
  if (
    a === undefined ||
    b === undefined ||
    old.evidence.length !== 1 ||
    next.evidence.length !== 1
  ) {
    return [reason("A unique evidence pointer is required for each slot.", a, b)]
  }
  if (
    (a.origin !== "generated" && a.origin !== "imported") ||
    (b.origin !== "generated" && b.origin !== "imported")
  ) {
    return [reason("OpenAPI callback or override provenance requires review.", a, b)]
  }

  const left = readWire(before, old, a)
  const right = readWire(after, next, b)
  if (typeof left === "string" || typeof right === "string") {
    return [reason(typeof left === "string" ? left : String(right), a, b)]
  }

  const behavior =
    opaque(old) || opaque(next)
      ? [
          reason(
            "An Effect transformation or opaque check can change behavior with the same wire shape.",
            a,
            b,
          ),
        ]
      : []
  if (left.kind === "empty" && right.kind === "empty") {
    return behavior
  }
  if (left.kind !== "schema" || right.kind !== "schema") {
    return [...behavior, reason("Adding or removing a response body requires review.", a, b)]
  }

  const requiredness: ReadonlyArray<Concern> =
    old.required === undefined || next.required === undefined || old.required === next.required
      ? []
      : [
          {
            rule: "request-slot-requiredness",
            effect: next.required ? "narrower" : "wider",
            before: a.location,
            after: b.location,
          },
        ]

  return [...behavior, ...requiredness, ...compareWireSchema(left, right)]
}

const verdict = (direction: Edge["direction"], effect: Concern["effect"]) => {
  if (effect === "unknown") {
    return "unclassified"
  }

  return effect === "different" || effect === (direction === "input" ? "narrower" : "wider")
    ? "potentially-breaking"
    : "compatible-change"
}

export type HttpWireFinding = Concern & {
  readonly operation: DeclarationKey
  readonly role: Edge["role"]
  readonly direction: Edge["direction"]
  readonly slot: Edge["slot"]
  readonly verdict: ReturnType<typeof verdict>
}

/** Compare matched HTTP slots and their supplied OpenAPI JSON artifacts without running definitions. */
export const compareHttpWire = (
  before: Snapshot,
  after: Snapshot,
  owner: string,
): ReadonlyArray<HttpWireFinding> => {
  const beforeArtifacts = wireArtifacts(before.artifacts)
  const afterArtifacts = wireArtifacts(after.artifacts)
  const old = sortedEdges(before, owner)
  const next = sortedEdges(after, owner)
  const oldAddresses = operationAddresses(before)
  const newAddresses = operationAddresses(after)
  const oldBehavior = schemaBehavior(before)
  const newBehavior = schemaBehavior(after)
  const opaque = (edge: Edge) => {
    if (edge.to.kind !== "selected") {
      return false
    }

    const key = declarationRowKey(edge.to.key)

    return HashMap.has(oldBehavior, key) || HashMap.has(newBehavior, key)
  }

  const keys: ReadonlyArray<string> = Array.fromIterable<string>(
    new Set(Object.keys(old).concat(Object.keys(next))),
  )

  return Array.flatMap(Array.sort(keys, Order.String), (key: string) => {
    const [left] = old[key] ?? []
    const [right] = next[key] ?? []
    const edge = left ?? right
    if (edge === undefined) {
      return []
    }
    const operation = declarationRowKey(edge.from)
    const address = Option.getOrUndefined(HashMap.get(oldAddresses, operation))
    const candidateAddress = Option.getOrUndefined(HashMap.get(newAddresses, operation))
    const concerns =
      left === undefined || right === undefined || old[key]?.length !== 1 || next[key]?.length !== 1
        ? [
            reason(
              "The slot is absent or ambiguous in one edition.",
              left?.evidence[0],
              right?.evidence[0],
            ),
          ]
        : address === undefined || address !== candidateAddress
          ? [
              reason(
                "Changes to the HTTP method or API path require review.",
                left.evidence[0],
                right.evidence[0],
              ),
            ]
          : compareSlot(beforeArtifacts, afterArtifacts, left, right, opaque)

    return Array.map(concerns, (concern) => {
      return {
        ...concern,
        operation: edge.from,
        role: edge.role,
        direction: edge.direction,
        slot: edge.slot,
        verdict: verdict(edge.direction, concern.effect),
      }
    })
  })
}
