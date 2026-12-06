import {
  Array,
  Cause,
  Deferred,
  Effect,
  Fiber,
  HashSet,
  Option,
  Order,
  pipe,
  Queue,
  Ref,
  Result,
} from "effect"
import type { ViteDevServer } from "vite"
import { contentClientIdentifier, contentClientPlaceholder } from "./ContentClient.js"
import type { compileSite, Snapshot } from "./compile.js"
import { searchClientIdentifier, searchClientPlaceholder } from "./SearchRendering.js"

/** A serialized rebuild loop owns watcher listeners and the last valid dev snapshot. */
export const developmentSession = <Requirements>(
  server: ViteDevServer,
  compile: Effect.Effect<Snapshot, Effect.Error<ReturnType<typeof compileSite>>, Requirements>,
  isRelevant: (file: string) => boolean,
  onReady: () => void = () => {},
) => {
  return Effect.gen(function* () {
    const queue = yield* Queue.sliding<void>(1)

    const previousBases = yield* Ref.make(HashSet.make(server.config.base))

    const state = yield* Ref.make<{
      readonly snapshot: Snapshot | undefined
      readonly failure: string | undefined
      readonly revision: number
    }>({ snapshot: undefined, failure: undefined, revision: 0 })

    const initial = yield* Deferred.make<void>()

    const worker = yield* Effect.forkScoped(
      Effect.forever(
        Effect.gen(function* () {
          yield* Queue.take(queue)
          yield* Effect.sleep("40 millis")
          yield* Queue.clear(queue)

          const { revision: started } = yield* Ref.get(state)

          const result = yield* Effect.result(compile)

          const current = yield* Ref.get(state)

          if (started !== current.revision) {
            return
          }

          if (Result.isSuccess(result)) {
            if (current.snapshot && current.snapshot.base !== result.success.base) {
              yield* Ref.update(previousBases, HashSet.add(current.snapshot.base))
            }

            yield* Ref.update(state, (value) => {
              return {
                ...value,
                snapshot: result.success,
                failure: undefined,
              }
            })
            server.ws.send({ type: "full-reload", path: "*" })
          } else {
            yield* Ref.update(state, (value) => {
              return { ...value, failure: result.failure.message }
            })
            server.ws.send({ type: "error", err: { message: result.failure.message, stack: "" } })
          }

          yield* Deferred.succeed(initial, undefined)
        }),
      ),
    )

    const invalidate = (_event?: string, file?: string) => {
      if (file !== undefined && !isRelevant(file)) {
        return
      }

      Effect.runSync(
        Ref.update(state, (current) => {
          return { ...current, revision: current.revision + 1 }
        }),
      )
      Queue.offerUnsafe(queue, undefined)
    }

    yield* Effect.acquireRelease(
      Effect.sync(() => {
        server.watcher.on("all", invalidate)
        invalidate()
        server.middlewares.use((request, response, next) => {
          const serve = Effect.gen(function* () {
            yield* Deferred.await(initial)

            const { snapshot, failure } = Ref.getUnsafe(state)

            const url = yield* Effect.try(() => {
              return new URL(request.url ?? "/", "http://localhost")
            })

            const pathname = url.pathname

            const base = snapshot?.base ?? server.config.base

            const runtimeBase = server.config.base

            if (
              pathname.startsWith(`${runtimeBase}@`) ||
              pathname.startsWith(`${runtimeBase}node_modules/`)
            ) {
              return next()
            }

            const currentPage =
              pathname.startsWith(base) &&
              snapshot &&
              Array.some(snapshot.assets, (asset) => {
                return asset.fileName === `${pathname.slice(base.length)}index.html`
              })

            const previousBase = pipe(
              Ref.getUnsafe(previousBases),
              Array.fromIterable,
              Array.sort(
                Order.mapInput(Order.flip(Order.Number), (prefix: string) => {
                  return prefix.length
                }),
              ),
              Array.findFirst((prefix) => {
                return (
                  prefix !== base &&
                  pathname.startsWith(prefix) &&
                  snapshot !== undefined &&
                  Array.some(snapshot.assets, (asset) => {
                    return asset.fileName === `${pathname.slice(prefix.length)}index.html`
                  })
                )
              }),
              Option.getOrUndefined,
            )

            if (!currentPage && previousBase) {
              response.writeHead(302, {
                Location: `${base}${pathname.slice(previousBase.length)}${url.search}`,
              })
              response.end()

              return
            }

            if (!pathname.startsWith(base)) {
              return next()
            }

            const requested = pathname.slice(base.length)

            const local =
              !requested.endsWith("/") &&
              Array.some(snapshot?.assets ?? [], (asset) => {
                return asset.fileName === `${requested}/index.html`
              })
                ? `${requested}/`
                : requested

            const resource = Option.getOrUndefined(
              Array.findFirst(
                [...(snapshot?.resources ?? []), ...(snapshot?.mountedResources ?? [])],
                (resource) => {
                  return resource.fileName === local
                },
              ),
            )

            if (resource) {
              response.setHeader("Content-Type", resource.contentType)
              response.end(resource.content)

              return
            }

            if (local !== "stato.css" && !local.endsWith("/") && local !== "") {
              request.url = `${runtimeBase}${local}${url.search}`

              return next()
            }

            const asset =
              snapshot &&
              Option.getOrUndefined(
                Array.findFirst(snapshot.assets, (asset) => {
                  return asset.fileName === `${local}index.html`
                }),
              )

            if (local !== "stato.css" && !asset && snapshot) {
              return next()
            }

            const errorScript = failure
              ? `<script type="module">import { ErrorOverlay } from ${JSON.stringify(`${runtimeBase}@vite/client`)}; document.body.append(new ErrorOverlay(${JSON.stringify({ message: failure, stack: "" }).replace(/</g, "\\u003c")}));</script>`
              : ""

            if (!snapshot) {
              response.statusCode = 500
              response.setHeader("Content-Type", "text/html; charset=utf-8")
              response.end(
                `<!doctype html><html><body><h1>Documentation compilation failed</h1><p>See the Vite error overlay for details.</p><script type="module" src="${runtimeBase}@vite/client"></script>${errorScript}</body></html>`,
              )

              return
            }

            if (local === "stato.css") {
              response.setHeader("Content-Type", "text/css; charset=utf-8")
              response.end(snapshot.css)

              return
            }

            const html = (asset?.html ?? "")
              .replace(
                `src="${searchClientPlaceholder}"`,
                `src="${runtimeBase}@id/${searchClientIdentifier}"`,
              )
              .replace(
                `src="${contentClientPlaceholder}"`,
                `src="${runtimeBase}@id/${contentClientIdentifier}"`,
              )

            response.setHeader("Content-Type", "text/html; charset=utf-8")

            // Rendered URLs already include the base. Vite’s HTML transform would prefix it again.
            const client = `<script type="module" src="${runtimeBase}@vite/client"></script>`

            response.end(
              html
                .replace("</head>", `${client}</head>`)
                .replace("</body>", `${errorScript}</body>`),
            )
          })

          Effect.runFork(
            serve.pipe(
              Effect.catchCause((cause) => {
                return Effect.sync(() => {
                  return next(Cause.squash(cause))
                })
              }),
            ),
          )
        })
        onReady()
      }),
      () => {
        return Effect.sync(() => {
          server.watcher.off("all", invalidate)
        }).pipe(Effect.andThen(Deferred.succeed(initial, undefined)))
      },
    )
    yield* Fiber.join(worker)
  })
}
