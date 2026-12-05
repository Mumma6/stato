import { Context, Effect, FileSystem, Layer, Ref } from "effect"
import { type compileSite, compileWithCache, type RenderCache, type Snapshot } from "./compile.js"

/** One development server owns one render cache and filesystem. Production always renders afresh. */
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
      const cache = yield* Ref.make<RenderCache | undefined>(undefined)
      const compile = Effect.fn("SiteCompiler.compile")(function* (
        ...[root, options, development, onDependencies]: Parameters<typeof compileSite>
      ) {
        return yield* compileWithCache(
          root,
          options,
          development,
          onDependencies,
          development ? cache : undefined,
        ).pipe(Effect.provideService(FileSystem.FileSystem, fileSystem))
      })

      return SiteCompiler.of({ compile })
    }),
  )
}
