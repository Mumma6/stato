import { Array, Data, Effect, HashMap, Option, Order, Schema } from "effect"
import {
  DeclarationCatalog,
  type DeclarationEdge,
  type DeclarationKey,
  type DeclarationRecord,
  declarationRowKey,
} from "./DeclarationCatalog.js"

type Snapshot = typeof DeclarationCatalog.Type
type Side = "before" | "after"
type Fact = DeclarationRecord["facts"][number]

export class DeclarationComparisonError extends Data.TaggedError("DeclarationComparisonError")<{
  readonly side: Side
  readonly code: "invalid-snapshot" | "unsupported-version" | "missing-package" | "unknown-edition"
  readonly detail: string
}> {
  override get message() {
    return `${this.side}: ${this.detail}`
  }
}

export type DeclarationChange =
  | {
      readonly kind: "added" | "removed"
      readonly record: DeclarationRecord
      readonly coverage: "unobserved"
    }
  | {
      readonly kind: "changed"
      readonly before: DeclarationRecord
      readonly after: DeclarationRecord
      readonly citationChanged: boolean
      readonly descriptionChanged: boolean
      readonly evidenceChanged: boolean
      readonly contract: "unchanged" | "changed" | "coverage-changed"
      readonly coverageChanged: boolean
      readonly relationshipsChanged: boolean
    }

const envelope = Schema.Struct({
  format: Schema.Literal("stato-declarations"),
  version: Schema.Number,
})

export const decodeDeclarationSnapshot = Effect.fnUntraced(function* (
  input: unknown,
  owner: string,
  side: Side,
) {
  if (Schema.is(envelope)(input) && input.version !== 1) {
    return yield* new DeclarationComparisonError({
      side,
      code: "unsupported-version",
      detail: `Unsupported declaration catalog version ${input.version}.`,
    })
  }

  const catalog = yield* Schema.decodeUnknownEffect(DeclarationCatalog)(input).pipe(
    Effect.mapError((cause) => {
      return new DeclarationComparisonError({
        side,
        code: "invalid-snapshot",
        detail: cause.message,
      })
    }),
  )
  const edition = Option.getOrUndefined(
    Array.findFirst(catalog.packages, ({ name }) => {
      return name === owner
    }),
  )
  if (edition === undefined) {
    return yield* new DeclarationComparisonError({
      side,
      code: "missing-package",
      detail: `The snapshot does not contain package ${owner}.`,
    })
  }
  if (edition.release.state !== "known") {
    return yield* new DeclarationComparisonError({
      side,
      code: "unknown-edition",
      detail: `The snapshot has no known release for package ${owner}.`,
    })
  }

  return { catalog, release: edition.release.value }
})

const sorted = <Value>(values: ReadonlyArray<Value>) => {
  return Array.sort(
    values,
    Order.mapInput(Order.String, (value: Value) => {
      return JSON.stringify(value)
    }),
  )
}

const keyOf = ({ key }: { readonly key: DeclarationKey }) => {
  return declarationRowKey(key)
}

const comparableRecords = (snapshot: Snapshot, owner: string) => {
  return HashMap.fromIterable(
    Array.flatMap(snapshot.records, (record) => {
      return record.key.package === owner
        ? [
            [
              keyOf(record),
              { ...record, evidence: sorted(record.evidence), facts: sorted(record.facts) },
            ] as const,
          ]
        : []
    }),
  )
}

const comparableEdges = (snapshot: Snapshot) => {
  return Array.groupBy(snapshot.edges, ({ from }) => {
    return declarationRowKey(from)
  })
}

const edgeShape = (edge: DeclarationEdge) => {
  if ("structuralType" in edge) {
    return {
      role: edge.role,
      slot: edge.slot,
      to: edge.to,
      direction: edge.direction,
      structuralType: edge.structuralType,
      wire: edge.wire,
      errorProvenance: edge.errorProvenance,
    }
  }
  if ("direction" in edge) {
    return {
      role: edge.role,
      slot: edge.slot,
      to: edge.to,
      direction: edge.direction,
      wire: edge.wire,
      required: edge.required,
    }
  }

  return { role: edge.role, slot: edge.slot, to: edge.to }
}

const different = (left: unknown, right: unknown) => {
  return JSON.stringify(left) !== JSON.stringify(right)
}

const contractFacts = (record: DeclarationRecord) => {
  return Array.filter(record.facts, ({ kind }) => {
    return (
      kind === "schema-field" ||
      kind === "http-operation" ||
      kind === "rpc-method" ||
      kind === "cli-command" ||
      kind === "cli-flag" ||
      kind === "cli-argument"
    )
  })
}

const coverageFact = ({ kind }: Fact) => {
  return (
    kind === "schema-behavior" ||
    kind === "schema-limit" ||
    kind === "http-limit" ||
    kind === "program-example-coverage"
  )
}

const compareRecord = (
  before: DeclarationRecord,
  after: DeclarationRecord,
  beforeEdges: ReadonlyArray<DeclarationEdge>,
  afterEdges: ReadonlyArray<DeclarationEdge>,
): ReadonlyArray<DeclarationChange> => {
  const prior = contractFacts(before)
  const current = contractFacts(after)
  const coverageChanged =
    different(Array.filter(before.facts, coverageFact), Array.filter(after.facts, coverageFact)) ||
    (prior.length === 0) !== (current.length === 0)
  const contract =
    (prior.length === 0) !== (current.length === 0)
      ? "coverage-changed"
      : different(prior, current)
        ? "changed"
        : "unchanged"
  const citationChanged = different(before.citation, after.citation)
  const descriptionChanged = before.description !== after.description
  const evidenceChanged =
    different(before.evidence, after.evidence) ||
    different(
      Array.filter(before.facts, (fact) => {
        return !coverageFact(fact) && !prior.includes(fact)
      }),
      Array.filter(after.facts, (fact) => {
        return !coverageFact(fact) && !current.includes(fact)
      }),
    )
  const relationshipsChanged = different(
    sorted(Array.map(beforeEdges, edgeShape)),
    sorted(Array.map(afterEdges, edgeShape)),
  )

  return citationChanged ||
    descriptionChanged ||
    evidenceChanged ||
    contract !== "unchanged" ||
    coverageChanged ||
    relationshipsChanged
    ? [
        {
          kind: "changed",
          before,
          after,
          citationChanged,
          descriptionChanged,
          evidenceChanged,
          contract,
          coverageChanged,
          relationshipsChanged,
        },
      ]
    : []
}

/** Compare publication records in baseline-to-candidate order. No application modules are loaded. */
export const compareDeclarationSnapshots = Effect.fn("stato.compareDeclarationSnapshots")(
  function* (before: unknown, after: unknown, owner: string) {
    const baseline = yield* decodeDeclarationSnapshot(before, owner, "before")
    const candidate = yield* decodeDeclarationSnapshot(after, owner, "after")
    const oldRows = comparableRecords(baseline.catalog, owner)
    const newRows = comparableRecords(candidate.catalog, owner)
    const oldEdges = comparableEdges(baseline.catalog)
    const newEdges = comparableEdges(candidate.catalog)
    const keys = Array.sort(
      Array.dedupe([...HashMap.keys(oldRows), ...HashMap.keys(newRows)]),
      Order.String,
    )
    const changes = Array.flatMap(keys, (key): ReadonlyArray<DeclarationChange> => {
      const prior = Option.getOrUndefined(HashMap.get(oldRows, key))
      const current = Option.getOrUndefined(HashMap.get(newRows, key))

      if (prior === undefined) {
        return current === undefined
          ? []
          : [{ kind: "added", record: current, coverage: "unobserved" }]
      }
      if (current === undefined) {
        return [{ kind: "removed", record: prior, coverage: "unobserved" }]
      }

      return compareRecord(prior, current, oldEdges[key] ?? [], newEdges[key] ?? [])
    })

    return { package: owner, before: baseline.release, after: candidate.release, changes }
  },
)
