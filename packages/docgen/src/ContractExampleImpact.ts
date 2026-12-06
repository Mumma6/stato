import {
  type DeclarationCatalog,
  type DeclarationRecord,
  declarationRowKey,
  GuideDeclarationEdge,
} from "@stato/core/declaration-catalog"
import { Array, HashSet, Option, Schema } from "effect"
import { publicationOrder } from "./ContractImpactTrace.js"

type Catalog = typeof DeclarationCatalog.Type
const Diagnostic = Schema.Struct({
  code: Schema.String,
  source: Schema.String,
  detail: Schema.optionalKey(Schema.String),
  line: Schema.optionalKey(Schema.Number),
})

export const FailedContractCheck = Schema.Struct({
  ok: Schema.Literal(false),
  diagnostics: Schema.Array(
    Schema.Union([
      Schema.Struct({
        ...Diagnostic.fields,
        code: Schema.Literals([
          "stato.example-json",
          "stato.example-schema",
          "stato.example-schema-reference",
          "stato.example-schema-decoder",
        ]),
        reference: Schema.String,
        exampleFile: Schema.String,
        detail: Schema.String,
        issues: Schema.Array(
          Schema.Struct({
            path: Schema.Array(Schema.Union([Schema.String, Schema.Number])),
            message: Schema.String,
          }),
        ),
      }),
      Diagnostic,
    ]),
  ),
})

export type ContractDiagnostic = (typeof FailedContractCheck.Type)["diagnostics"][number]
type JsonDiagnostic = Extract<ContractDiagnostic, { readonly exampleFile: string }>
type ProgramCheck = Extract<DeclarationRecord["facts"][number], { kind: "program-example-check" }>
type JsonExample = {
  readonly kind: "schema-json"
  readonly source: string
  readonly reference: string
  readonly fence?: number
}
type ProgramExample = {
  readonly kind: "program"
  readonly source: string
  readonly fenceLine: number
  readonly mode: ProgramCheck["mode"]
  readonly sha256: string
}
type Example = JsonExample | ProgramExample

export type ContractExampleResult =
  | (Example & { readonly status: "verified" | "stale" | "unexercised" })
  | (JsonExample & { readonly status: "failed"; readonly diagnostic: JsonDiagnostic })

const exampleKey = (example: Example) => {
  return example.kind === "schema-json"
    ? JSON.stringify([example.kind, example.source, example.reference, example.fence])
    : JSON.stringify([example.kind, example.source, example.fenceLine])
}

const jsonExamples = (catalog: Catalog, reached: HashSet.HashSet<string>) => {
  return Array.groupBy(
    Array.flatMap(
      Array.filter(catalog.edges, Schema.is(GuideDeclarationEdge)),
      (edge: GuideDeclarationEdge) => {
        const evidence = edge.evidence[0]
        if (
          edge.to.kind !== "selected" ||
          !HashSet.has(reached, declarationRowKey(edge.to.key)) ||
          evidence === undefined ||
          (edge.role !== "verifies-json" && edge.role !== "example-input")
        ) {
          return []
        }

        const example: ContractExampleResult = {
          kind: "schema-json",
          source: evidence.location.path,
          reference: `@ref/schema:${edge.to.key.name}`,
          ...(edge.fence === undefined ? {} : { fence: edge.fence }),
          status: edge.role === "verifies-json" ? "verified" : "unexercised",
        }

        return [{ guide: declarationRowKey(edge.from), example }]
      },
    ),
    ({ guide }) => {
      return guide
    },
  )
}

const programExamples = (
  record: DeclarationRecord | undefined,
): ReadonlyArray<ContractExampleResult> => {
  return Array.flatMap(record?.facts ?? [], (fact) => {
    return fact.kind === "program-example-check"
      ? [
          {
            kind: "program",
            source: fact.source,
            fenceLine: fact.fenceLine,
            mode: fact.mode,
            sha256: fact.sha256,
            status: "verified",
          },
        ]
      : []
  })
}

export const collectContractExamples = (
  baseline: Catalog,
  candidate: Catalog | undefined,
  reached: HashSet.HashSet<string>,
  diagnostics: ReadonlyArray<ContractDiagnostic>,
) => {
  const before = jsonExamples(baseline, reached)
  const after = candidate === undefined ? {} : jsonExamples(candidate, reached)
  const reported = new Set<ContractDiagnostic>()

  const examplesFor = (
    key: string,
    prior: DeclarationRecord | undefined,
    current: DeclarationRecord | undefined,
  ): ReadonlyArray<ContractExampleResult> => {
    const fresh = new Map<string, ContractExampleResult>()
    const candidates = Array.map(after[key] ?? [], ({ example }) => {
      return example
    })
    for (const example of [...candidates, ...programExamples(current)]) {
      fresh.set(exampleKey(example), example)
    }

    const old = Array.map(before[key] ?? [], ({ example }) => {
      return example
    })
    const guideSources = Array.flatMap(prior?.evidence ?? [], (evidence) => {
      return evidence.basis === "markdown" ? [evidence.location.path] : []
    })
    for (const example of [...old, ...programExamples(prior)]) {
      if (fresh.has(exampleKey(example))) {
        continue
      }

      const failure =
        example.kind === "schema-json"
          ? Option.getOrUndefined(
              Array.findFirst(diagnostics, (diagnostic): diagnostic is JsonDiagnostic => {
                return (
                  "exampleFile" in diagnostic &&
                  diagnostic.exampleFile === example.source &&
                  diagnostic.reference === example.reference &&
                  guideSources.includes(diagnostic.source)
                )
              }),
            )
          : undefined
      if (example.kind === "schema-json" && failure !== undefined) {
        fresh.set(exampleKey(example), { ...example, status: "failed", diagnostic: failure })
        reported.add(failure)
      } else {
        fresh.set(exampleKey(example), {
          ...example,
          status: example.status === "verified" ? "stale" : "unexercised",
        })
      }
    }

    return publicationOrder(Array.fromIterable(fresh.values()), exampleKey)
  }

  return {
    examplesFor,
    unmatched: () => {
      return Array.filter(diagnostics, (item) => {
        return !reported.has(item)
      })
    },
  }
}
