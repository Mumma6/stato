import * as path from "node:path"
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import type { EditionOptions } from "@stato/core"
import { Array, Deferred, Effect, Fiber, FileSystem, Layer, Option, Ref } from "effect"
import type { Plugin, ResolvedConfig, UserConfig } from "vite"
import {
  contentClientIdentifier,
  contentClientPlaceholder,
  contentClientSource,
} from "./ContentClient.js"
import { loadSiteConfig, type StatoOptions } from "./config.js"
import { ContentError, discoverFiles } from "./content.js"
import { developmentSession } from "./DevelopmentSession.js"
import { writeEditionArtifact } from "./EditionArtifact.js"
import { notFoundMiddleware } from "./NotFoundMiddleware.js"
import { searchClientSource } from "./SearchClient.js"
import { searchClientIdentifier, searchClientPlaceholder } from "./SearchRendering.js"
import { SiteCompiler } from "./SiteCompiler.js"

const compilerLayer = SiteCompiler.layer.pipe(Layer.provide(NodeFileSystem.layer))
const viteTemporaryConfig = /\.[cm]?[jt]s\.timestamp-\d+-[\da-f]+\.mjs$/u

export const stato = (options: StatoOptions = {}): Plugin => {
  const notFoundHtml = Ref.makeUnsafe<string | undefined>(undefined)

  const resolved = Ref.makeUnsafe(Option.none<ResolvedConfig>())

  const stopDevelopment = Ref.makeUnsafe<Effect.Effect<void>>(Effect.void)
  const httpApiExplorer = Ref.makeUnsafe<string | undefined>(undefined)
  const edition = Ref.makeUnsafe<
    { readonly scope: EditionOptions; readonly base: string } | undefined
  >(undefined)
  const explorer = Ref.makeUnsafe<string | undefined>(undefined)

  return {
    name: "stato",
    config(config, env) {
      return loadSiteConfig(path.resolve(config.root ?? process.cwd()), options, env).pipe(
        Effect.tap((site) => {
          return Ref.set(
            explorer,
            site.schemaExplorer === undefined
              ? undefined
              : path.resolve(config.root ?? process.cwd(), site.schemaExplorer),
          )
        }),
        Effect.tap((site) => {
          return Ref.set(
            httpApiExplorer,
            site.httpApiExplorer === undefined
              ? undefined
              : path.resolve(config.root ?? process.cwd(), site.httpApiExplorer),
          )
        }),
        Effect.map((site): UserConfig => {
          return {
            appType: "mpa",
            base: site.base,
            build: {
              rollupOptions: {
                input: [
                  "stato:static",
                  ...(site.search ? [searchClientIdentifier] : []),
                  ...(site.enhanceContent ? [contentClientIdentifier] : []),
                ],
              },
            },
          }
        }),
        Effect.provide(NodeFileSystem.layer),
        Effect.runPromise,
      )
    },
    configResolved: (config) => {
      Effect.runSync(Ref.set(resolved, Option.some(config)))
    },
    resolveId: (id) => {
      return id === contentClientIdentifier
        ? "\0stato-content-client"
        : id === searchClientIdentifier
          ? "\0stato-search-client"
          : id === "stato:static"
            ? "\0stato-static"
            : undefined
    },
    load: (id) => {
      return id === "\0stato-content-client"
        ? contentClientSource(Ref.getUnsafe(explorer), Ref.getUnsafe(httpApiExplorer))
        : id === "\0stato-search-client"
          ? searchClientSource()
          : id === "\0stato-static"
            ? "export {}"
            : undefined
    },
    generateBundle(_options, bundle) {
      return SiteCompiler.use((compiler) => {
        return compiler.compile(Option.getOrThrow(Ref.getUnsafe(resolved)).root, options)
      }).pipe(
        Effect.tap((snapshot) => {
          const searchChunk = Array.findFirst(Object.values(bundle), (output) => {
            return output.type === "chunk" && output.facadeModuleId === "\0stato-search-client"
          })

          if (snapshot.search && Option.isNone(searchChunk)) {
            return Effect.fail(
              new ContentError({
                source: "search",
                detail: "The search browser entry is missing from the build output.",
              }),
            )
          }

          const client = Option.getOrUndefined(searchChunk)?.fileName

          const contentChunk = Option.getOrUndefined(
            Array.findFirst(Object.values(bundle), (output) => {
              return output.type === "chunk" && output.facadeModuleId === "\0stato-content-client"
            }),
          )

          if (
            Array.some(snapshot.assets, (asset) => {
              return asset.html.includes(`src="${contentClientPlaceholder}"`)
            }) &&
            contentChunk === undefined
          ) {
            return Effect.fail(
              new ContentError({
                source: "content",
                detail: "The content browser entry is missing from the build output.",
              }),
            )
          }

          return Effect.sync(() => {
            Effect.runSync(
              Ref.set(
                edition,
                snapshot.edition === undefined
                  ? undefined
                  : { scope: snapshot.edition, base: snapshot.base },
              ),
            )
            Array.forEach(Object.entries(bundle), ([name, output]) => {
              if (output.type === "chunk" && output.facadeModuleId === "\0stato-static") {
                delete bundle[name]
              }
            })
            this.emitFile({ type: "asset", fileName: "stato.css", source: snapshot.css })
            this.emitFile({ type: "asset", fileName: "404.html", source: snapshot.notFoundHtml })
            Array.forEach([...snapshot.resources, ...snapshot.mountedResources], (resource) => {
              return this.emitFile({
                type: "asset",
                fileName: resource.fileName,
                source: resource.content,
              })
            })

            Array.forEach(snapshot.assets, (asset) => {
              this.emitFile({
                type: "asset",
                fileName: asset.fileName,
                source: asset.html
                  .replace(
                    `src="${searchClientPlaceholder}"`,
                    `src="${snapshot.base}${client ?? ""}"`,
                  )
                  .replace(
                    `src="${contentClientPlaceholder}"`,
                    `src="${snapshot.base}${contentChunk?.fileName ?? ""}"`,
                  ),
              })
            })
          })
        }),
        Effect.asVoid,
        Effect.provide(compilerLayer),
        Effect.runPromise,
      )
    },
    writeBundle: {
      order: "post",
      sequential: true,
      handler(output) {
        const value = Ref.getUnsafe(edition)
        if (value === undefined) {
          return
        }

        const config = Option.getOrThrow(Ref.getUnsafe(resolved))
        return writeEditionArtifact(
          path.resolve(config.root, output.dir ?? config.build.outDir),
          value.scope,
          value.base,
        ).pipe(Effect.provide(NodeFileSystem.layer), Effect.runPromise)
      },
    },
    closeBundle: () => {
      return Effect.runPromise(Ref.getUnsafe(stopDevelopment))
    },
    configureServer(server) {
      const config = Option.getOrThrow(Ref.getUnsafe(resolved))

      const watched = Ref.makeUnsafe<ReadonlyArray<string>>([
        path.resolve(config.root, options.configFile ?? "stato.config.ts"),
      ])

      const lastSuccessfulDependencies = Ref.makeUnsafe<ReadonlyArray<string>>([])

      const compile = SiteCompiler.use((compiler) => {
        return compiler.compile(config.root, options, true, (dependencies) => {
          const recoveryPaths = Array.dedupe([
            ...dependencies,
            ...Ref.getUnsafe(lastSuccessfulDependencies),
          ])

          Effect.runSync(Ref.set(watched, recoveryPaths))
          server.watcher.add(recoveryPaths)
        })
      }).pipe(
        Effect.tap((snapshot) => {
          return Effect.gen(function* () {
            yield* Ref.set(lastSuccessfulDependencies, snapshot.dependencies)
            yield* Ref.set(watched, snapshot.dependencies)
            yield* Ref.set(notFoundHtml, snapshot.notFoundHtml)

            const previous = yield* Ref.get(explorer)
            const previousHttp = yield* Ref.get(httpApiExplorer)

            if (previous !== snapshot.schemaExplorer || previousHttp !== snapshot.httpApiExplorer) {
              yield* Ref.set(explorer, snapshot.schemaExplorer)
              yield* Ref.set(httpApiExplorer, snapshot.httpApiExplorer)
              yield* Effect.sync(() => {
                const client = server.moduleGraph.getModuleById("\0stato-content-client")

                if (client !== undefined) {
                  server.moduleGraph.invalidateModule(client)
                }
              })
            }
          })
        }),
      )

      const isRelevant = (file: string) => {
        // Vite writes beside the config if no node_modules directory is available.
        if (viteTemporaryConfig.test(path.basename(file))) {
          return false
        }

        return Array.some(Ref.getUnsafe(watched), (entry) => {
          return file === entry || file.startsWith(`${entry}${path.sep}`)
        })
      }

      const ready = Deferred.makeUnsafe<void>()

      const fiber = Effect.runFork(
        developmentSession(server, compile, isRelevant, () => {
          Effect.runSync(Deferred.succeed(ready, undefined))
        }).pipe(Effect.scoped, Effect.provide(compilerLayer)),
      )

      Effect.runSync(Ref.set(stopDevelopment, Fiber.interrupt(fiber)))

      return Deferred.await(ready).pipe(
        Effect.as(() => {
          server.middlewares.use(
            notFoundMiddleware(() => {
              return Ref.getUnsafe(notFoundHtml)
            }),
          )
        }),
        Effect.runPromise,
      )
    },
    configurePreviewServer(server) {
      return Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem

        const file = path.resolve(server.config.root, server.config.build.outDir, "404.html")

        if (!(yield* fileSystem.exists(file))) {
          return yield* new ContentError({
            source: file,
            detail: "The built missing-page view is absent. Run the site build before preview.",
          })
        }

        const html = yield* fileSystem.readFileString(file)

        const pages = Array.filter(yield* discoverFiles(path.dirname(file)), (entry) => {
          return entry.endsWith(".html")
        })

        return () => {
          server.middlewares.use(
            notFoundMiddleware(() => {
              return html
            }, pages),
          )
        }
      }).pipe(Effect.provide(NodeFileSystem.layer), Effect.runPromise)
    },
  }
}
