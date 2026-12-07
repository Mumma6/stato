import { Array, Effect, HashSet, Schema } from "effect"
import { collectContractExamples, FailedContractCheck } from "./ContractExampleImpact.js"
import { type ContractUse, publicationOrder, traceContractUses } from "./ContractImpactTrace.js"
import {
  type DeclarationCatalog,
  type DeclarationKey,
  declarationRowKey,
} from "./DeclarationCatalog.js"
import {
  compareDeclarationSnapshots,
  type DeclarationChange,
  decodeDeclarationSnapshot,
} from "./DeclarationComparison.js"
import { compareHttpWire } from "./HttpWireComparison.js"

type Catalog = typeof DeclarationCatalog.Type
export interface ContractSnapshot {
  readonly catalog: Catalog
  readonly artifacts: ReadonlyMap<string, string>
}

export type ContractCandidate =
  | { readonly kind: "published"; readonly snapshot: ContractSnapshot }
  | { readonly kind: "failed"; readonly report: unknown }

const selectedKey = (key: DeclarationKey): ReadonlyArray<DeclarationKey> => {
  return key.kind === "schema" && key.path.length > 0 ? [key, { ...key, path: [] }] : [key]
}

const changedDeclarations = (changes: ReadonlyArray<DeclarationChange>) => {
  return Array.flatMap(changes, (change): ReadonlyArray<DeclarationKey> => {
    if (change.kind === "changed") {
      const key = change.before.key
      return key.kind !== "guide" &&
        (change.contract === "changed" || change.coverageChanged || change.relationshipsChanged)
        ? selectedKey(key)
        : []
    }

    return change.record.key.kind === "guide" ? [] : selectedKey(change.record.key)
  })
}

const usesOf = (
  baseline: Catalog,
  candidate: Catalog | undefined,
  seeds: ReadonlyArray<DeclarationKey>,
) => {
  return {
    baseline: traceContractUses(baseline, seeds),
    candidate:
      candidate === undefined
        ? new Map<string, ContractUse>()
        : traceContractUses(candidate, seeds),
  }
}

export const compareContractImpact = Effect.fn("stato.compareContractImpact")(function* (
  owner: string,
  baseline: ContractSnapshot,
  candidate: ContractCandidate,
) {
  const compared =
    candidate.kind === "published"
      ? yield* compareDeclarationSnapshots(baseline.catalog, candidate.snapshot.catalog, owner)
      : undefined
  const previous =
    compared?.before ??
    (yield* decodeDeclarationSnapshot(baseline.catalog, owner, "before")).release
  const diagnostics =
    candidate.kind === "failed"
      ? (yield* Schema.decodeUnknownEffect(FailedContractCheck)(candidate.report)).diagnostics
      : []
  const current = candidate.kind === "published" ? candidate.snapshot.catalog : undefined
  const changes = compared?.changes ?? []
  const failureReferences = HashSet.fromIterable(
    Array.flatMap(diagnostics, (diagnostic) => {
      return "reference" in diagnostic ? [diagnostic.reference] : []
    }),
  )
  const affected = [
    ...changedDeclarations(changes),
    ...Array.flatMap(baseline.catalog.records, ({ key }) => {
      return key.package === owner &&
        key.kind === "schema" &&
        key.side === "encoded" &&
        key.path.length === 0 &&
        HashSet.has(failureReferences, `@ref/schema:${key.name}`)
        ? [key]
        : []
    }),
  ]
  const wire =
    candidate.kind === "published" ? compareHttpWire(baseline, candidate.snapshot, owner) : []
  const initial = usesOf(baseline.catalog, current, affected)
  const wireSeeds = Array.flatMap(wire, ({ operation, verdict }) => {
    const key = declarationRowKey(operation)
    return verdict !== "unclassified" && !initial.baseline.has(key) && !initial.candidate.has(key)
      ? [operation]
      : []
  })
  const uses =
    wireSeeds.length === 0
      ? initial
      : usesOf(baseline.catalog, current, [...affected, ...wireSeeds])
  const keys = publicationOrder(
    Array.fromIterable(new Set<string>([...uses.baseline.keys(), ...uses.candidate.keys()])),
    (key) => {
      return key
    },
  )
  const examples = collectContractExamples(
    baseline.catalog,
    current,
    HashSet.fromIterable(keys),
    diagnostics,
  )
  const affectedUses = Array.flatMap(keys, (key: string) => {
    const old = uses.baseline.get(key)
    const next = uses.candidate.get(key)
    const observed = next ?? old
    if (observed === undefined || observed.declaration.key.kind === "schema") {
      return []
    }

    const guide = observed.declaration.key.kind === "guide"
    const checks = guide ? examples.examplesFor(key, old?.declaration, next?.declaration) : []
    const coverage = guide
      ? checks.some(({ status }) => {
          return status === "verified" || status === "failed"
        })
        ? ("exercised" as const)
        : ("uncovered" as const)
      : undefined

    return [
      {
        key: observed.declaration.key,
        citation: observed.declaration.citation,
        candidate:
          candidate.kind === "failed"
            ? ("incomplete" as const)
            : next === undefined
              ? ("unobserved" as const)
              : ("observed" as const),
        path: observed.path,
        ...(coverage === undefined ? {} : { coverage, examples: checks }),
      },
    ]
  })

  return {
    package: owner,
    before: previous,
    candidate:
      compared === undefined
        ? { state: "incomplete" as const }
        : { state: "published" as const, release: compared.after },
    changes,
    wire: Array.filter(wire, ({ operation }) => {
      const key = declarationRowKey(operation)
      return uses.baseline.has(key) || uses.candidate.has(key)
    }),
    uses: affectedUses,
    unmatchedDiagnostics: examples.unmatched(),
  }
})

export { wireArtifactDigest } from "./HttpWireArtifact.js"
export { compareHttpWire, type HttpWireFinding } from "./HttpWireComparison.js"
