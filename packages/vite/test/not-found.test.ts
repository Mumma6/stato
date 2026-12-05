import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Array, Effect } from "effect"
import { build, createServer, preview } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const setup = Effect.fn("test.missingPageFixture")(function* () {
  const { root, fileSystem } = yield* fixture("stato-missing-")

  yield* fileSystem.makeDirectory(join(root, "content/guide"), { recursive: true })
  yield* fileSystem.makeDirectory(join(root, "public"))
  yield* fileSystem.writeFileString(join(root, "public/download"), "An extensionless asset")
  yield* fileSystem.writeFileString(
    join(root, "stato.config.ts"),
    'export default { site: { title: "Missing <page>", url: "https://example.com" }, base: "/manual/", search: false, enhanceContent: false }',
  )
  yield* fileSystem.writeFileString(
    join(root, "content/guide/index.md"),
    "---\ntitle: Writing guide\n---\n## Writing\n\nYour documentation starts here.",
  )

  return { root, fileSystem }
})

it.effect("renders script-free recovery without creating a published document", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* setup()
    const snapshot = yield* compileSite(root)
    const window = yield* windowFor(snapshot.notFoundHtml)

    expect(window.document.title).toBe("Page not found · Missing <page>")
    expect(window.document.querySelector("h1")?.textContent).toBe("This page could not be found.")
    expect(window.document.querySelector('a[href="/manual/guide/"]')?.textContent).toBe(
      "Missing <page>.",
    )
    expect(window.document.querySelector('link[rel="stylesheet"]')?.getAttribute("href")).toBe(
      "/manual/stato.css",
    )
    expect(window.document.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe(
      "noindex",
    )
    expect(window.document.querySelectorAll("script, link[rel=canonical]")).toHaveLength(0)
    expect(window.document.querySelector('a[href="/manual/search/"]')).toBeNull()
    expect(snapshot.index.documents).toHaveLength(1)
    expect(snapshot.assets).toHaveLength(1)
    expect(
      Array.findFirst(snapshot.resources, (resource) => {
        return resource.fileName === "sitemap.xml" && resource.content.includes("404")
      })._tag,
    ).toBe("None")

    yield* fileSystem.writeFileString(join(root, "public/404.html"), "Collision")
    const failure = yield* Effect.flip(compileSite(root))

    expect(failure.message).toContain("Public assets cannot replace generated HTML")
    yield* fileSystem.remove(join(root, "public/404.html"))
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default { site: { title: "Documentation" } }',
    )
    yield* fileSystem.writeFileString(join(root, "content/index.md"), "---\ntitle: Home\n---\nHome")
    const searchable = yield* compileSite(root)

    expect(searchable.notFoundHtml).toContain('href="/search/"')
    expect(searchable.notFoundHtml).toContain('href="/"')
  }).pipe(Effect.provide(testLayer))
})

it.live(
  "preserves real 404 responses and existing pages/assets in dev and built preview",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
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
          })
        },
      )
      yield* Effect.tryPromise(() => {
        return server.listen()
      })
      const devAddress = server.httpServer?.address()

      if (!devAddress || typeof devAddress === "string") {
        return yield* Effect.die("Expected a listening dev server")
      }

      const verify = Effect.fn("test.missingPageResponses")(function* (port: number) {
        const origin = `http://127.0.0.1:${port}`

        yield* Effect.forEach(
          ["/manual/missing/", "/manual/", "/manual/missing"],
          Effect.fnUntraced(function* (pathname) {
            const response = yield* Effect.tryPromise(() => {
              return fetch(`${origin}${pathname}`)
            })
            expect(response.status).toBe(404)
            expect(response.headers.get("content-type")).toContain("text/html")
            const html = yield* Effect.tryPromise(() => {
              return response.text()
            })
            expect(html).toContain("This page could not be found.")
            expect(html).toContain('href="/manual/guide/"')
            expect(html).not.toContain("<script")
          }),
        )
        const head = yield* Effect.tryPromise(() => {
          return fetch(`${origin}/manual/missing/`, { method: "HEAD" })
        })
        expect(head.status).toBe(404)
        expect(
          yield* Effect.tryPromise(() => {
            return head.text()
          }),
        ).toBe("")

        yield* Effect.forEach(
          [
            ["guide/", "Your documentation starts here."],
            ["guide?source=test", "Your documentation starts here."],
            ["download", "An extensionless asset"],
            ["stato.css", "--stato-text"],
          ] as const,
          Effect.fnUntraced(function* ([pathname, expected]) {
            const response = yield* Effect.tryPromise(() => {
              return fetch(`${origin}/manual/${pathname}`)
            })
            expect(response.status, `${origin}/manual/${pathname}`).toBe(200)
            expect(
              yield* Effect.tryPromise(() => {
                return response.text()
              }),
            ).toContain(expected)
          }),
        )
      })
      yield* verify(devAddress.port)
      yield* Effect.tryPromise(() => {
        return server.close()
      })
      yield* Effect.tryPromise(() => {
        return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
      })
      expect(yield* fileSystem.readFileString(join(root, "dist/404.html"))).toContain(
        "Page not found",
      )

      const built = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return preview({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [stato()],
            preview: { host: "127.0.0.1", port: 0 },
          })
        }),
        (server) => {
          return Effect.promise(() => {
            return server.close()
          })
        },
      )
      const address = built.httpServer.address()

      if (!address || typeof address === "string") {
        return yield* Effect.die("Expected a listening preview server")
      }

      yield* verify(address.port)
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.effect("reports an unbuilt preview instead of silently serving an empty site", () => {
  return Effect.gen(function* () {
    const { root } = yield* setup()

    const failure = yield* Effect.flip(
      Effect.tryPromise(() => {
        return preview({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
      }),
    )

    expect(String(failure.cause)).toContain("Run the site build before preview")
    expect(String(failure.cause)).toContain("404.html")
  }).pipe(Effect.provide(testLayer))
})
