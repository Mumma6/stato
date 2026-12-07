import { PreviewOrigin } from "@stato/core"
import { compareContractImpact } from "@stato/core/contract-impact"
import {
  DeclarationCatalog,
  declarationCatalogFilename,
  HttpDeclarationEdge,
} from "@stato/core/declaration-catalog"
import { Array, Console, Effect, FileSystem, Option, Path, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { CommandFailure, commandFailure } from "./CommandFailure.js"

import { renderContractMarkdown } from "./ContractMarkdown.js"

const SiteManifest = Schema.Struct({
  version: Schema.Literal(1),
  base: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/u)),
})

const readJson = Effect.fnUntraced(function* <Value>(
  schema: Schema.Decoder<Value>,
  source: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const fail = commandFailure("read contract input", source)
  const input = yield* fileSystem.readFileString(source).pipe(Effect.mapError(fail))

  return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(input).pipe(
    Effect.mapError(fail),
  )
})

const snapshotFrom = Effect.fn("stato.readContractSnapshot")(function* (directory: string) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = yield* fileSystem
    .realPath(directory)
    .pipe(Effect.mapError(commandFailure("open saved build", directory)))
  const manifest = yield* readJson(SiteManifest, path.join(root, "stato-site.json"))
  const catalog = yield* readJson(DeclarationCatalog, path.join(root, declarationCatalogFilename))
  const paths = Array.dedupe(
    Array.flatMap(
      Array.filter(catalog.edges, Schema.is(HttpDeclarationEdge)),
      (edge: HttpDeclarationEdge) => {
        return Array.map(edge.evidence, ({ location }) => {
          return location.path
        })
      },
    ),
  )
  const files = yield* Effect.forEach(paths, (citation) => {
    return Effect.gen(function* () {
      const file = path.join(root, citation.slice(manifest.base.length))
      const fail = commandFailure("read OpenAPI artifact", file)
      if (!citation.startsWith(manifest.base)) {
        return yield* fail("The published artifact is outside the deployment base.")
      }
      if (!(yield* fileSystem.exists(file).pipe(Effect.mapError(fail)))) {
        return Option.none()
      }

      const resolved = yield* fileSystem.realPath(file).pipe(Effect.mapError(fail))
      if (resolved !== file) {
        return yield* fail("Store the artifact in the saved build without symbolic links.")
      }

      const bytes = yield* fileSystem.readFileString(file).pipe(Effect.mapError(fail))

      return Option.some([citation, bytes] as const)
    })
  })

  return {
    catalog,
    artifacts: new Map(Array.getSomes(files)),
    base: manifest.base,
    directory: path.relative(path.resolve("."), root).split(path.sep).join("/"),
  }
})

export const contractCommand = Command.make(
  "check-contracts",
  {
    baseline: Argument.String("baseline").pipe(
      Argument.withDescription("Saved baseline build directory"),
    ),
    candidate: Flag.String("candidate").pipe(
      Flag.withDescription("Saved candidate build directory"),
      Flag.optional,
    ),
    failedCheck: Flag.String("failed-check").pipe(
      Flag.withDescription("JSON from a failed stato check"),
      Flag.optional,
    ),
    owner: Flag.String("package").pipe(Flag.withSchema(Schema.NonEmptyString)),
    format: Flag.Literals("format", ["json", "markdown"]).pipe(Flag.withDefault("json")),
    previewOrigin: Flag.String("preview-origin").pipe(
      Flag.withSchema(PreviewOrigin),
      Flag.optional,
    ),
    failOn: Flag.Literals("fail-on", ["breaking", "review"]).pipe(Flag.optional),
  },
  Effect.fn(function* ({ baseline, candidate, failedCheck, owner, failOn, format, previewOrigin }) {
    if (Option.isSome(candidate) === Option.isSome(failedCheck)) {
      return yield* new CommandFailure({
        operation: "check contracts",
        source: baseline,
        detail: "Select exactly one of --candidate and --failed-check.",
      })
    }

    if (Option.isSome(previewOrigin) && (format !== "markdown" || Option.isNone(candidate))) {
      return yield* new CommandFailure({
        operation: "check contracts",
        source: "--preview-origin",
        detail: "A preview origin requires a saved candidate and Markdown output.",
      })
    }

    const previous = yield* snapshotFrom(baseline)
    const next = Option.isSome(candidate)
      ? { kind: "published" as const, snapshot: yield* snapshotFrom(candidate.value) }
      : {
          kind: "failed" as const,
          report: yield* readJson(Schema.Unknown, Option.getOrThrow(failedCheck)),
        }
    const report = yield* compareContractImpact(owner, previous, next).pipe(
      Effect.mapError(commandFailure("check contracts", baseline)),
    )
    const breaking = Array.some(report.wire, ({ verdict }) => {
      return verdict === "potentially-breaking"
    })
    const review =
      report.candidate.state === "incomplete" ||
      Array.some(report.wire, ({ verdict }) => {
        return verdict === "unclassified"
      }) ||
      Array.some(report.changes, (change) => {
        return (
          change.kind !== "changed" ||
          change.coverageChanged ||
          change.contract !== "unchanged" ||
          change.relationshipsChanged
        )
      })
    const policy = Option.getOrUndefined(failOn) ?? "report"
    const ok = policy === "report" || (!breaking && (policy !== "review" || !review))

    const origin = Option.getOrUndefined(previewOrigin)
    const candidateLinks =
      next.kind === "published"
        ? { ...next.snapshot, ...(origin === undefined ? {} : { origin }) }
        : undefined
    const output =
      format === "markdown"
        ? renderContractMarkdown(report, policy, ok, previous, candidateLinks)
        : JSON.stringify({ version: 1, ok, policy, ...report }, null, 2)

    yield* Console.log(output)

    if (!ok) {
      return yield* new CommandFailure({
        operation: "check contracts",
        source: baseline,
        detail: `The ${policy} policy rejected the contract report.`,
      })
    }
  }),
).pipe(
  Command.withDescription(
    "Compare saved contract artifacts and report affected documentation as JSON",
  ),
)
