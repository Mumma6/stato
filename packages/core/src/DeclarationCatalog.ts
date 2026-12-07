import { Array, Effect, HashSet, Option, Order, Schema } from "effect"
import type { DeclarationCatalogOptions } from "./Config.js"

const NonEmpty = Schema.Trim.check(Schema.isNonEmpty())
const SourcePath = Schema.String.check(
  Schema.isPattern(/^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\\\p{Cc}]+$/u),
)
const ReferenceCitation = Schema.Struct({
  route: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/u)),
  fragment: Schema.optionalKey(Schema.String.check(Schema.isNonEmpty())),
})

const DeclaredEvidence = Schema.Struct({
  kind: Schema.Literal("declared"),
  basis: Schema.Literal("effect-schema"),
  location: Schema.optionalKey(Schema.Struct({ kind: Schema.Literal("source"), path: SourcePath })),
})

const GuideEvidence = Schema.Struct({
  kind: Schema.Literal("authored"),
  basis: Schema.Literal("markdown"),
  location: Schema.Struct({ kind: Schema.Literal("source"), path: SourcePath }),
})

const JsonCheckEvidence = Schema.Struct({
  kind: Schema.Literal("observed"),
  basis: Schema.Literal("schema-json-check"),
  location: Schema.Struct({ kind: Schema.Literal("source"), path: SourcePath }),
})

const FenceNumber = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))

const ProgramExampleCheck = Schema.Struct({
  kind: Schema.Literal("program-example-check"),
  source: SourcePath,
  fenceLine: FenceNumber,
  snippetLine: FenceNumber,
  mode: Schema.Literals(["type", "runtime", "both"]),
  sha256: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/u)),
  outcome: Schema.Literal("passed"),
  via: Schema.Literals(["authored-guide", "included-source"]),
})

const ProgramExampleCoverage = Schema.Struct({
  kind: Schema.Literal("program-example-coverage"),
  state: Schema.Literal("unavailable"),
  reason: Schema.Literal(
    "No checked source matches this published guide or a complete included TypeScript file.",
  ),
})

const GuideExample = Schema.Struct({
  kind: Schema.Literal("guide-example"),
  fence: FenceNumber,
  source: Schema.optionalKey(SourcePath),
  region: Schema.optionalKey(
    Schema.Struct({
      name: NonEmpty,
      startLine: FenceNumber,
      endLine: FenceNumber,
    }),
  ),
})

const RpcSourceEvidence = Schema.Struct({
  kind: Schema.Literal("declared"),
  basis: Schema.Literal("effect-rpc"),
  location: Schema.optionalKey(Schema.Struct({ kind: Schema.Literal("source"), path: SourcePath })),
})

export type RpcSourceEvidence = typeof RpcSourceEvidence.Type

const OpenRpcEvidence = Schema.Struct({
  kind: Schema.Literal("declared"),
  basis: Schema.Literal("openrpc"),
  location: Schema.Struct({
    kind: Schema.Literal("artifact"),
    path: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*openrpc\.json$/u)),
    pointer: Schema.String.check(Schema.isPattern(/^(?:\/(?:[^~]|~[01])*)?$/u)),
  }),
})

export type OpenRpcEvidence = typeof OpenRpcEvidence.Type

const RpcMethodFact = Schema.Struct({
  kind: Schema.Literal("rpc-method"),
  tag: NonEmpty,
  parameterStructure: Schema.String,
  mode: Schema.Literals(["unary", "stream"]),
  wireErrors: Schema.Union([
    Schema.Struct({ state: Schema.Literal("known"), value: Schema.String }),
    Schema.Struct({ state: Schema.Literal("unknown"), reason: NonEmpty }),
  ]),
  streamExtension: Schema.optionalKey(Schema.String),
})

const OpenApiEvidence = Schema.Struct({
  kind: Schema.Literal("declared"),
  basis: Schema.Literal("openapi"),
  origin: Schema.Literals([
    "generated",
    "override",
    "transform",
    "override-and-transform",
    "imported",
  ]),
  sourceFile: Schema.optionalKey(SourcePath),
  location: Schema.Struct({
    kind: Schema.Literal("artifact"),
    path: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*openapi\.json$/u)),
    pointer: Schema.String.check(Schema.isPattern(/^(?:\/(?:[^~]|~[01])*)?$/u)),
    sha256: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/u))),
  }),
})

export type OpenApiEvidence = typeof OpenApiEvidence.Type

const HttpOperationFact = Schema.Struct({
  kind: Schema.Literal("http-operation"),
  method: NonEmpty,
  path: NonEmpty,
  operationId: NonEmpty,
  parameters: Schema.Array(
    Schema.Struct({
      name: NonEmpty,
      location: NonEmpty,
      required: Schema.Boolean,
    }),
  ),
})

const HttpLimitation = Schema.Struct({
  kind: Schema.Literal("http-limit"),
  reason: NonEmpty,
})

const Constraint = Schema.Struct({
  kind: Schema.Literals(["structural", "opaque"]),
  label: Schema.String,
})

export type DeclarationConstraint = typeof Constraint.Type

const SchemaFieldFact = Schema.Struct({
  kind: Schema.Literal("schema-field"),
  displayType: NonEmpty,
  required: Schema.Boolean,
  constraints: Schema.Array(Constraint),
})

const SchemaBehavior = Schema.Struct({
  kind: Schema.Literal("schema-behavior"),
  state: Schema.Literal("unobserved"),
})

const SchemaLimitation = Schema.Struct({
  kind: Schema.Literal("schema-limit"),
  reason: NonEmpty,
})

const CliFallback = Schema.Literals(["default", "dynamic", "configuration", "prompt"])
const CliParameter = {
  input: NonEmpty,
  required: Schema.Boolean,
  fallback: Schema.Array(CliFallback),
  repeat: Schema.optionalKey(
    Schema.Struct({
      min: Schema.optionalKey(Schema.Number),
      max: Schema.optionalKey(Schema.Number),
    }),
  ),
}

export const CliDeclarationFact = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("cli-command"),
    command: Schema.Array(NonEmpty),
    alias: Schema.optionalKey(NonEmpty),
  }),
  Schema.Struct({
    kind: Schema.Literal("cli-flag"),
    ...CliParameter,
    scope: Schema.Literals(["local", "inherited", "global"]),
    owner: Schema.Array(NonEmpty),
    occurrence: Schema.Array(NonEmpty),
    aliases: Schema.Array(NonEmpty),
    optionalValue: Schema.Boolean,
  }),
  Schema.Struct({
    kind: Schema.Literal("cli-argument"),
    ...CliParameter,
    name: NonEmpty,
    position: FenceNumber,
  }),
])

export type CliDeclarationFact = typeof CliDeclarationFact.Type

const CliEvidence = Schema.Struct({
  kind: Schema.Literal("declared"),
  basis: Schema.Literal("effect-cli"),
  location: Schema.optionalKey(Schema.Struct({ kind: Schema.Literal("source"), path: SourcePath })),
})

export const DeclarationKey = Schema.Struct({
  package: NonEmpty,
  kind: Schema.Literals(["schema", "http-api", "rpc", "guide", "cli"]),
  name: NonEmpty,
  path: Schema.Array(
    Schema.Struct({
      kind: Schema.Literals(["field", "operation", "method", "command", "flag", "argument"]),
      key: Schema.String,
    }),
  ),
  side: Schema.Literals(["encoded", "type", "none"]),
})

export type DeclarationKey = typeof DeclarationKey.Type

export const declarationRowKey = ({ package: owner, kind, name, path, side }: DeclarationKey) => {
  return JSON.stringify([
    owner,
    kind,
    name,
    Array.map(path, ({ kind, key }) => {
      return [kind, key]
    }),
    side,
  ])
}

export const DeclarationRecord = Schema.Struct({
  key: DeclarationKey,
  citation: ReferenceCitation,
  description: Schema.optionalKey(Schema.String),
  evidence: Schema.Array(
    Schema.Union([
      DeclaredEvidence,
      OpenApiEvidence,
      RpcSourceEvidence,
      OpenRpcEvidence,
      GuideEvidence,
      CliEvidence,
    ]),
  ).check(Schema.isMinLength(1)),
  facts: Schema.Array(
    Schema.Union([
      SchemaFieldFact,
      SchemaLimitation,
      SchemaBehavior,
      HttpOperationFact,
      HttpLimitation,
      RpcMethodFact,
      GuideExample,
      CliDeclarationFact,
      ProgramExampleCheck,
      ProgramExampleCoverage,
    ]),
  ),
})

export type DeclarationRecord = typeof DeclarationRecord.Type

const EdgeTarget = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("selected"), key: DeclarationKey }),
  Schema.Struct({ kind: Schema.Literal("inline") }),
  Schema.Struct({ kind: Schema.Literal("unknown"), reason: NonEmpty }),
])

export const HttpDeclarationEdge = Schema.Struct({
  from: DeclarationKey,
  role: Schema.Literals(["http-request", "http-response", "http-error"]),
  direction: Schema.Literals(["input", "output"]),
  slot: Schema.Array(Schema.String).check(Schema.isMinLength(1)),
  to: EdgeTarget,
  wire: Schema.String,
  required: Schema.optionalKey(Schema.Boolean),
  evidence: Schema.Array(OpenApiEvidence).check(Schema.isMinLength(1)),
})

export type HttpDeclarationEdge = typeof HttpDeclarationEdge.Type

export const RpcDeclarationEdge = Schema.Struct({
  from: DeclarationKey,
  role: Schema.Literals(["rpc-payload", "rpc-result", "rpc-stream-item", "rpc-error"]),
  direction: Schema.Literals(["input", "output"]),
  slot: Schema.Array(Schema.String).check(Schema.isMinLength(1)),
  to: EdgeTarget,
  citation: ReferenceCitation,
  structuralType: Schema.String,
  wire: Schema.optionalKey(Schema.String),
  errorProvenance: Schema.optionalKey(Schema.Literals(["operation", "operation-and-middleware"])),
  evidence: Schema.Array(Schema.Union([RpcSourceEvidence, OpenRpcEvidence])).check(
    Schema.isMinLength(1),
  ),
})

export type RpcDeclarationEdge = typeof RpcDeclarationEdge.Type

export const GuideDeclarationEdge = Schema.Struct({
  from: DeclarationKey,
  role: Schema.Literals(["mentions", "embeds", "example-input", "verifies-json"]),
  slot: Schema.Array(Schema.String),
  to: EdgeTarget,
  citation: ReferenceCitation,
  fence: Schema.optionalKey(FenceNumber),
  evidence: Schema.Array(Schema.Union([GuideEvidence, JsonCheckEvidence])).check(
    Schema.isMinLength(1),
  ),
})

export type GuideDeclarationEdge = typeof GuideDeclarationEdge.Type

const DeclarationEdge = Schema.Union([
  HttpDeclarationEdge,
  RpcDeclarationEdge,
  GuideDeclarationEdge,
])

export type DeclarationEdge = typeof DeclarationEdge.Type

const declarationEdgeKey = (edge: DeclarationEdge) => {
  return JSON.stringify([
    declarationRowKey(edge.from),
    edge.role,
    edge.slot,
    edge.to.kind === "selected" ? declarationRowKey(edge.to.key) : edge.to.kind,
  ])
}

export const declarationCatalogFilename = "stato-declarations.json"

export const DeclarationCatalog = Schema.Struct({
  format: Schema.Literal("stato-declarations"),
  version: Schema.Literal(1),
  packages: Schema.Array(
    Schema.Struct({
      name: NonEmpty,
      release: Schema.Union([
        Schema.Struct({ state: Schema.Literal("known"), value: NonEmpty }),
        Schema.Struct({ state: Schema.Literal("unknown"), reason: NonEmpty }),
      ]),
    }),
  ),
  records: Schema.Array(DeclarationRecord),
  edges: Schema.Array(DeclarationEdge),
}).check(
  Schema.makeFilter(({ packages, records, edges }) => {
    const duplicate = Option.getOrUndefined(
      Array.findFirst(
        Object.entries(
          Array.groupBy(records, ({ key }) => {
            return declarationRowKey(key)
          }),
        ),
        ([, rows]) => {
          return rows.length > 1
        },
      ),
    )

    if (duplicate) {
      const [key, rows] = duplicate
      const citations = Array.map(rows, ({ citation }) => {
        return citation.fragment === undefined
          ? citation.route
          : `${citation.route}#${citation.fragment}`
      })

      return `Duplicate declaration ${key}: ${citations.join(", ")}`
    }

    if (
      Array.dedupe(
        Array.map(packages, ({ name }) => {
          return name
        }),
      ).length !== packages.length
    ) {
      return "Duplicate catalog package."
    }

    if (
      Array.some(records, ({ key }) => {
        return !Array.some(packages, ({ name }) => {
          return name === key.package
        })
      })
    ) {
      return "Declaration records must belong to a listed catalog package."
    }

    if (HashSet.size(HashSet.fromIterable(Array.map(edges, declarationEdgeKey))) !== edges.length) {
      return "Duplicate declaration edge for the same source, role, slot and target."
    }

    const rows = HashSet.fromIterable(
      Array.map(records, ({ key }) => {
        return declarationRowKey(key)
      }),
    )
    const missing = Option.getOrUndefined(
      Array.findFirst(edges, ({ from, to }) => {
        return (
          !HashSet.has(rows, declarationRowKey(from)) ||
          (to.kind === "selected" && !HashSet.has(rows, declarationRowKey(to.key)))
        )
      }),
    )
    if (missing) {
      return `Unpublished declaration in edge ${declarationEdgeKey(missing)}.`
    }

    return undefined
  }),
)

export const makeDeclarationCatalog = Effect.fnUntraced(function* (
  options: typeof DeclarationCatalogOptions.Type,
  records: ReadonlyArray<DeclarationRecord>,
  edges: ReadonlyArray<DeclarationEdge> = [],
) {
  const owners = Array.sort(
    Array.dedupe([
      options.package,
      ...Array.map(records, ({ key }) => {
        return key.package
      }),
    ]),
    Order.String,
  )

  return yield* Schema.decodeUnknownEffect(DeclarationCatalog)({
    format: "stato-declarations",
    version: 1,
    packages: Array.map(owners, (name) => {
      return {
        name,
        release:
          name !== options.package || options.release === undefined
            ? { state: "unknown", reason: "No package release was configured." }
            : { state: "known", value: options.release },
      }
    }),
    records: Array.sort(
      records,
      Order.mapInput(Order.String, ({ key }: DeclarationRecord) => {
        return declarationRowKey(key)
      }),
    ),
    edges: Array.sort(edges, Order.mapInput(Order.String, declarationEdgeKey)),
  })
})
