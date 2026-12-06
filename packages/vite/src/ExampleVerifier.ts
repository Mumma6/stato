import { createRequire } from "node:module"
import * as nodePath from "node:path"
import * as NodeServices from "@effect/platform-node/NodeServices"
import type { ExampleVerification } from "@stato/core"
import { Array, Context, Data, Effect, FileSystem, Layer, Path, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { sourceDigest } from "./SourceDigest.js"

export class VerificationFailure extends Data.TaggedError("VerificationFailure")<{
  readonly source: string
  readonly detail: string
  readonly code?: string
  readonly line?: number
}> {
  override get message() {
    return `${this.source}: ${this.detail}`
  }
}

export interface VerifiedExample {
  readonly source: string
  readonly fenceLine: number
  readonly snippetLine: number
  readonly mode: "type" | "runtime" | "both"
  readonly outcome: "passed"
  readonly sha256: string
}

export const exampleReportFilename = "stato-examples.json"

/** A separate process isolates the consumer's selected Vitest runtime from Vite's build. */
export class ExampleVerifier extends Context.Service<
  ExampleVerifier,
  {
    readonly verify: (
      root: string,
      selection: ExampleVerification,
    ) => Effect.Effect<ReadonlyArray<VerifiedExample>, VerificationFailure>
  }
>()("@stato/vite/ExampleVerifier") {
  static readonly layer = Layer.effect(
    ExampleVerifier,
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner

      const verify = Effect.fn("ExampleVerifier.verify")(function* (
        root: string,
        selection: ExampleVerification,
      ) {
        const failure = (cause: unknown) => {
          return new VerificationFailure({
            source: "example verification",
            detail: cause instanceof Error ? cause.message : String(cause),
          })
        }

        const { checkExamples, inspectExamples } = yield* Effect.tryPromise({
          try: () => {
            return import("@stato/docgen/examples")
          },
          catch: failure,
        })
        const sources = Array.dedupe(
          Array.map(selection.sources, (source) => {
            return path.resolve(root, source)
          }),
        )
        const mode = selection.mode ?? "both"
        const tsconfig = selection.tsconfig
        const fingerprint = (source: string) => {
          return fileSystem
            .readFileString(source)
            .pipe(Effect.map(sourceDigest), Effect.mapError(failure))
        }
        const unchanged = Effect.fnUntraced(function* (source: string, before: string) {
          if ((yield* fingerprint(source)) !== before) {
            return yield* new VerificationFailure({
              source,
              code: "stato.example.changed",
              detail:
                "The selected source changed during verification. Rebuild to verify the current source.",
            })
          }
        })
        const snippets = yield* Effect.forEach(sources, (source) => {
          return Effect.gen(function* () {
            const sha256 = yield* fingerprint(source)
            const checked = yield* (
              mode === "runtime" || tsconfig === undefined
                ? inspectExamples(source)
                : checkExamples(source, { tsconfig: path.resolve(root, tsconfig) }).pipe(
                    Effect.map(({ snippets }) => {
                      return snippets
                    }),
                  )
            ).pipe(
              Effect.provideService(FileSystem.FileSystem, fileSystem),
              Effect.provideService(Path.Path, path),
              Effect.mapError((cause) => {
                return new VerificationFailure({
                  source: cause.issues[0]?.source ?? source,
                  code: mode === "runtime" ? "stato.example.inventory" : "stato.example.type",
                  ...(cause.issues[0] === undefined ? {} : { line: cause.issues[0].fenceLine }),
                  detail: `${mode === "runtime" ? "Example inventory" : "Example type check"}: ${cause.message}`,
                })
              }),
            )

            if (checked.length === 0) {
              return yield* new VerificationFailure({
                source,
                code: "stato.example.coverage",
                detail: "No marked examples found. Select files with import.meta.vitest fences.",
              })
            }

            yield* unchanged(source, sha256)

            return Array.map(checked, (snippet): VerifiedExample => {
              return {
                ...snippet,
                source: path.relative(root, source),
                mode,
                outcome: "passed",
                sha256,
              }
            })
          })
        })
        const report = Array.flatten(snippets)

        if (mode === "type") {
          return report
        }

        if (selection.vitestConfig === undefined) {
          return yield* failure("Set vitestConfig for runtime example verification.")
        }

        const config = path.resolve(root, selection.vitestConfig)

        if (!(yield* fileSystem.exists(config).pipe(Effect.mapError(failure)))) {
          return yield* new VerificationFailure({
            source: config,
            detail: "The selected Vitest configuration does not exist.",
          })
        }

        const vitestEntry = yield* Effect.try({
          try: () => {
            return createRequire(nodePath.join(root, "package.json")).resolve("vitest/node")
          },
          catch: () => {
            return new VerificationFailure({
              source: config,
              detail:
                "Install compatible Vitest and @effect/doctest in the consumer project and configure the official doctest plugin.",
            })
          },
        })
        const options = {
          root,
          config,
          include: [],
          includeSource: sources,
          watch: false,
          passWithNoTests: false,
        }
        const runner = `import {createVitest} from ${JSON.stringify(vitestEntry)};
const sources=${JSON.stringify(sources)};
const context=await createVitest(${JSON.stringify(options)});
try{
  await context.standalone();
  const specifications=(await context.globTestSpecifications(sources)).filter(specification=>sources.includes(specification.moduleId));
  if(specifications.length!==sources.length){console.error("Expected exactly one test module for each selected example file. Check the doctest plugin and includeSource configuration.");process.exitCode=1;}
  else if(!specifications.every(specification=>specification.project.vite.config.plugins.some(plugin=>plugin.name==="effect-doctest"))){console.error("The selected example project must configure the official @effect/doctest plugin before runtime verification.");process.exitCode=1;}
  else{const result=await context.runTestSpecifications(specifications,true);if(result.testModules.length!==sources.length||result.testModules.some(module=>!module.ok())||result.unhandledErrors.length){process.exitCode=1;}}
}finally{await context.close();}
`

        yield* Effect.gen(function* () {
          const child = yield* spawner.spawn(
            ChildProcess.make(process.execPath, ["--input-type=module", "--eval", runner], {
              cwd: root,
            }),
          )
          const [output, exitCode] = yield* Effect.all(
            [child.all.pipe(Stream.decodeText(), Stream.mkString), child.exitCode],
            { concurrency: "unbounded" },
          )

          if (Number(exitCode) !== 0) {
            return yield* new VerificationFailure({
              source: config,
              code: "stato.example.runtime",
              detail: `Selected runtime examples failed (exit ${Number(exitCode)}).\n${output}`,
            })
          }
        }).pipe(
          Effect.timeout("60 seconds"),
          Effect.scoped,
          Effect.mapError((cause) => {
            return cause instanceof VerificationFailure ? cause : failure(cause)
          }),
        )

        yield* Effect.forEach(
          snippets,
          Effect.fnUntraced(function* (sourceExamples) {
            const first = sourceExamples[0]
            if (first !== undefined) {
              yield* unchanged(path.resolve(root, first.source), first.sha256)
            }
          }),
          { discard: true },
        )

        return report
      })

      return ExampleVerifier.of({ verify })
    }),
  )
}

export const verifyExamples = Effect.fn("stato.verifyExamples")(
  function* (root: string, selection: ExampleVerification) {
    const verifier = yield* ExampleVerifier

    return yield* verifier.verify(root, selection)
  },
  Effect.provide(ExampleVerifier.layer.pipe(Layer.provide(NodeServices.layer))),
)
