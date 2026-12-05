import { stato } from "@stato/vite"
import { Context, Effect, Layer, Path, type Scope } from "effect"
import { build, createServer, type InlineConfig, preview } from "vite"
import { type CommandFailure, commandFailure } from "./CommandFailure.js"

export interface ServerOptions {
  readonly root: string
  readonly port: number
}

export class SiteRunner extends Context.Service<
  SiteRunner,
  {
    readonly build: (root: string) => Effect.Effect<void, CommandFailure>
    readonly develop: (options: ServerOptions) => Effect.Effect<void, CommandFailure, Scope.Scope>
    readonly preview: (options: ServerOptions) => Effect.Effect<void, CommandFailure, Scope.Scope>
  }
>()("@stato/cli/SiteRunner") {
  static readonly layer = Layer.effect(
    SiteRunner,
    Effect.gen(function* () {
      const path = yield* Path.Path

      const config = (root: string): InlineConfig => {
        return {
          root: path.resolve(root),
          configFile: false,
          clearScreen: false,
          plugins: [stato()],
        }
      }

      const buildSite = Effect.fn("SiteRunner.build")(function* (root: string) {
        yield* Effect.tryPromise({
          try: () => {
            return build(config(root))
          },
          catch: commandFailure("build", path.resolve(root)),
        })
      })

      const develop = Effect.fn("SiteRunner.develop")(function* (options: ServerOptions) {
        const failure = commandFailure("dev", path.resolve(options.root))
        const server = yield* Effect.acquireRelease(
          Effect.tryPromise({
            try: () => {
              return createServer({
                ...config(options.root),
                server: { port: options.port, strictPort: true, host: "localhost" },
              })
            },
            catch: failure,
          }),
          (server) => {
            return Effect.promise(() => {
              return server.close()
            })
          },
        )

        yield* Effect.tryPromise({
          try: () => {
            return server.listen()
          },
          catch: failure,
        })
        yield* Effect.sync(() => {
          server.printUrls()
        })

        yield* Effect.never
      })

      const previewSite = Effect.fn("SiteRunner.preview")(function* (options: ServerOptions) {
        const server = yield* Effect.acquireRelease(
          Effect.tryPromise({
            try: () => {
              return preview({
                ...config(options.root),
                preview: { port: options.port, strictPort: true, host: "localhost" },
              })
            },
            catch: commandFailure("preview", path.resolve(options.root)),
          }),
          (server) => {
            return Effect.promise(() => {
              return server.close()
            })
          },
        )

        yield* Effect.sync(() => {
          server.printUrls()
        })

        yield* Effect.never
      })

      return SiteRunner.of({ build: buildSite, develop, preview: previewSite })
    }),
  )
}
