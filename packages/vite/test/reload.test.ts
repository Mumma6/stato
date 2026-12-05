import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Data, Effect } from "effect"
import { createServer } from "vite"
import { stato } from "../src/index.js"
import { fixture, testLayer } from "./fixtures.js"

class MissingAddress extends Data.TaggedError("MissingAddress")<Record<never, never>> {}

const readHtml = (url: string) => {
  return Effect.tryPromise(() => {
    return fetch(url)
  }).pipe(
    Effect.flatMap((response) => {
      return Effect.tryPromise(() => {
        return response.text()
      })
    }),
  )
}

it.effect(
  "reloads additions, renames, deletions and config imports, retaining the valid snapshot after errors",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-reload-")

      const home = "---\ntitle: Home\n---\n## Welcome\n"

      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(join(root, "content/index.md"), home)
      yield* fileSystem.writeFileString(
        join(root, "identity.ts"),
        'export const title = "Initial site"',
      )
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'import { title } from "./identity"; export default { site: { title }, base: "/docs/" }',
      )

      const server = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return createServer({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [stato()],
            server: { host: "127.0.0.1", port: 0 },
          })
        }),
        (server) => {
          return Effect.promise(() => {
            return server.close()
          }).pipe(
            Effect.tap(() => {
              return Effect.sync(() => {
                return expect(server.watcher.listenerCount("all")).toBe(0)
              })
            }),
          )
        },
      )

      yield* Effect.tryPromise(() => {
        return server.listen()
      })

      const address = server.httpServer?.address()

      if (!address || typeof address === "string") {
        return yield* new MissingAddress()
      }

      const url = `http://127.0.0.1:${address.port}/docs/`

      const read = readHtml(url)

      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .toContain("Initial site")
      })
      expect(yield* read).not.toContain('href="/docs/docs/stato.css"')
      yield* fileSystem.writeFileString(
        join(root, "content/new.md"),
        "---\ntitle: Added page\n---\n## Added",
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .toContain('href="/docs/new/"')
      })
      yield* fileSystem.rename(join(root, "content/new.md"), join(root, "content/renamed.md"))
      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .toContain('href="/docs/renamed/"')
      })
      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .not.toContain('href="/docs/new/"')
      })
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        `${home}\n[Missing](/absent/)`,
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .toContain("ErrorOverlay")
      })
      expect(yield* read).toContain("Welcome")
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        `${home}\nA recovered page.`,
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .toContain("A recovered page.")
      })
      expect(yield* read).not.toContain("new ErrorOverlay")
      yield* fileSystem.writeFileString(
        join(root, "identity.ts"),
        'export const title = "Updated site"',
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .toContain("Updated site")
      })
      yield* fileSystem.writeFileString(join(root, "content/index.md"), `${home}\nFirst change`)
      yield* fileSystem.writeFileString(join(root, "content/index.md"), `${home}\nLatest change`)
      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .toContain("Latest change")
      })
      yield* fileSystem.remove(join(root, "content/renamed.md"))
      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .not.toContain('href="/docs/renamed/"')
      })
      yield* fileSystem.writeFileString(
        join(root, "content/draft.md"),
        "---\ntitle: Local draft\ndraft: true\n---\nDraft",
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .toContain("Local draft")
      })
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'import { title } from "./identity"; export default { site: { title }, base: "/manual/" }',
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .toContain('href="/manual/stato.css"')
      })
      expect(
        (yield* Effect.tryPromise(() => {
          return fetch(url)
        })).url,
      ).toContain("/manual/")
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'import { title } from "./identity"; export default { site: { title }, base: "/" }',
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .toContain('href="/stato.css"')
      })
      expect(
        (yield* Effect.tryPromise(() => {
          return fetch(`http://127.0.0.1:${address.port}/manual/`)
        })).url,
      ).toBe(`http://127.0.0.1:${address.port}/`)
      expect(yield* readHtml(`http://127.0.0.1:${address.port}/docs/@vite/client`)).toContain(
        "WebSocket",
      )
    }).pipe(Effect.provide(testLayer))
  },
  20000,
)

it.effect(
  "shows the initial compilation failure and recovers when the source is fixed",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-initial-error-")

      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default { site: { title: "Recovery" } }',
      )
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Home\n---\n[Missing](/absent/)",
      )

      const server = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return createServer({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [stato()],
            server: { host: "127.0.0.1", port: 0 },
          })
        }),
        (server) => {
          return Effect.promise(() => {
            return server.close()
          }).pipe(
            Effect.tap(() => {
              return Effect.sync(() => {
                return expect(server.watcher.listenerCount("all")).toBe(0)
              })
            }),
          )
        },
      )

      yield* Effect.tryPromise(() => {
        return server.listen()
      })

      const address = server.httpServer?.address()

      if (!address || typeof address === "string") {
        return yield* new MissingAddress()
      }

      const read = readHtml(`http://127.0.0.1:${address.port}/`)

      expect(yield* read).toContain("The target does not exist")
      expect(yield* read).toContain("new ErrorOverlay")
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Recovered\n---\n## Ready",
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(() => {
            return Effect.runPromise(read)
          })
          .toContain("Recovered")
      })
      expect(yield* read).not.toContain("new ErrorOverlay")
    }).pipe(Effect.provide(testLayer))
  },
  10000,
)
