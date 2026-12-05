import { createRequire } from "node:module"
import * as nodePath from "node:path"
import * as NodeServices from "@effect/platform-node/NodeServices"
import type { ExampleVerification } from "@stato/core"
import { Array, Context, Data, Effect, FileSystem, Layer, Path, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

export class VerificationFailure extends Data.TaggedError("VerificationFailure")<{
  readonly source: string
  readonly detail: string
}> {
  override get message() {
    return `${this.source}: ${this.detail}`
  }
}

/** A separate process isolates the consumer's selected Vitest runtime from Vite's build. */
export class ExampleVerifier extends Context.Service<
  ExampleVerifier,
  {
    readonly verify: (
      root: string,
      selection: ExampleVerification,
    ) => Effect.Effect<void, VerificationFailure>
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

        const { checkExamples } = yield* Effect.tryPromise({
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
        const config = path.resolve(root, selection.vitestConfig)

        if (!(yield* fileSystem.exists(config).pipe(Effect.mapError(failure)))) {
          return yield* new VerificationFailure({
            source: config,
            detail: "The selected Vitest configuration does not exist.",
          })
        }

        yield* Effect.forEach(sources, (source) => {
          return Effect.gen(function* () {
            const checked = yield* checkExamples(source, {
              tsconfig: path.resolve(root, selection.tsconfig),
            }).pipe(
              Effect.provideService(FileSystem.FileSystem, fileSystem),
              Effect.provideService(Path.Path, path),
              Effect.mapError(failure),
            )

            if (checked.count === 0) {
              return yield* new VerificationFailure({
                source,
                detail: "No marked examples found. Select files with import.meta.vitest fences.",
              })
            }
          })
        })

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
      })

      return ExampleVerifier.of({ verify })
    }),
  )
}

export const verifyExamples = Effect.fn("stato.verifyExamples")(
  function* (root: string, selection: ExampleVerification) {
    const verifier = yield* ExampleVerifier

    yield* verifier.verify(root, selection)
  },
  Effect.provide(ExampleVerifier.layer.pipe(Layer.provide(NodeServices.layer))),
)
