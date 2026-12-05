import { Context, Effect, FileSystem, Layer } from "effect"
import { compileSite, type Snapshot } from "./compile.js"

/** A replaceable compilation boundary; the layer captures its filesystem dependency. */
export class SiteCompiler extends Context.Service<
  SiteCompiler,
  {
    readonly compile: (
      ...arguments_: Parameters<typeof compileSite>
    ) => Effect.Effect<Snapshot, Effect.Error<ReturnType<typeof compileSite>>>
  }
>()("@stato/vite/SiteCompiler") {
  static readonly layer = Layer.effect(
    SiteCompiler,
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem

      const compile = Effect.fn("SiteCompiler.compile")(function* (
        ...arguments_: Parameters<typeof compileSite>
      ) {
        return yield* compileSite(...arguments_).pipe(
          Effect.provideService(FileSystem.FileSystem, fileSystem),
        )
      })

      return SiteCompiler.of({ compile })
    }),
  )
}
