import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Array, Effect, HashSet, Option } from "effect"
import { build, createServer } from "vite"
import { compileSite, parsePage, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

it.effect("decodes metadata scalars and extracts nested/inline heading and link facts", () => {
  return Effect.gen(function* () {
    const page = yield* parsePage(
      "guide.md",
      "---\ntitle: Guide\ndraft: false\norder: 2\n---\n## **Hello** `code`\n\n> ### Nested\n> [Home](/)\n\n## Hello code\n",
    )

    expect(page.document.metadata).toEqual({ title: "Guide", draft: false, order: 2 })
    expect(
      Array.map(page.document.headings, (h) => {
        return h.id
      }),
    ).toEqual(["hello-code", "nested", "hello-code-2"])
    expect(page.document.links[0]?.target).toBe("/")
    yield* Effect.forEach(
      ["draft: yes", "order: many"],
      Effect.fnUntraced(function* (field) {
        const error = yield* Effect.flip(
          parsePage("bad.md", `---\ntitle: Bad\n${field}\n---\nBody`),
        )

        expect(error.message).toContain(field.split(":")[0])
        expect(error.message).toContain("bad.md")
      }),
    )
  })
})

it.effect(
  "loads typed config and emits published navigation, exact anchors and rewritten links",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-connected-")

      yield* fileSystem.makeDirectory(join(root, "content/guide"), { recursive: true })
      yield* fileSystem.makeDirectory(join(root, "public"))
      yield* fileSystem.writeFileString(join(root, "public/file.txt"), "asset")
      yield* fileSystem.writeFileString(
        join(root, "identity.ts"),
        'export const title = "Fixture site"',
      )
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'import { title } from "./identity"; export default { site: { title }, base: "/docs/", enhanceContent: false }',
      )
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Home\n---\n## Start\n\n[Guide](./guide/index.md#nested)\n\n[Asset](/file.txt)",
      )
      yield* fileSystem.writeFileString(
        join(root, "content/guide/index.md"),
        "---\ntitle: Guide\n---\n## **Nested**\n\n> ### Repeated\n\n## Repeated\n\n## Åäö `code` [Home](/)\n",
      )
      yield* fileSystem.writeFileString(
        join(root, "content/draft.md"),
        "---\ntitle: Hidden\ndraft: true\n---\n## Preview",
      )

      const snapshot = yield* compileSite(root)

      expect(snapshot.dependencies).toContain(join(root, "identity.ts"))
      expect(snapshot.index.documents).toHaveLength(2)

      const dev = yield* compileSite(root, {}, true)

      expect(
        Option.getOrUndefined(
          Array.findFirst(dev.assets, (a) => {
            return a.fileName === "draft/index.html"
          }),
        )?.html,
      ).toContain("Draft · Development preview")
      yield* Effect.tryPromise(() => {
        return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
      })

      const html = yield* fileSystem.readFileString(join(root, "dist/guide/index.html"))

      const window = yield* windowFor(html)

      expect(window.document.title).toBe("Guide · Fixture site")
      expect(window.document.querySelectorAll("script")).toHaveLength(0)
      expect(window.document.querySelectorAll("a a")).toHaveLength(0)
      expect(
        window.document.querySelector("#åäö-code-home > .stato-section-link")?.getAttribute("href"),
      ).toBe("#%C3%A5%C3%A4%C3%B6-code-home")
      expect(window.document.getElementById("åäö-code-home")?.getAttribute("aria-label")).toBe(
        "Åäö code Home",
      )

      const ids = Array.map(Array.fromIterable(window.document.querySelectorAll("[id]")), (e) => {
        return e.id
      })

      expect(HashSet.size(HashSet.fromIterable(ids))).toBe(ids.length)
      Array.forEach(Array.fromIterable(window.document.querySelectorAll("#toc a")), (anchor) => {
        expect(
          window.document.getElementById(
            decodeURIComponent(anchor.getAttribute("href")?.slice(1) ?? ""),
          ),
        ).not.toBeNull()
      })
      expect(window.document.querySelector('[aria-current="page"]')?.getAttribute("href")).toBe(
        "/docs/guide/",
      )
      expect(window.document.querySelector("#sidebar")?.textContent).not.toContain("Hidden")

      const home = yield* fileSystem.readFileString(join(root, "dist/index.html"))

      expect(home).toContain('href="/docs/guide/#nested"')
      expect(home).toContain('href="/docs/file.txt"')
      expect(html).not.toContain('href="/docs/docs/stato.css"')
      yield* Effect.tryPromise(() => {
        return expect(
          build({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [stato({ content: "elsewhere" })],
          }),
        ).rejects.toThrow("conflicts")
      })
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default { site: { title: "" } }',
      )

      const invalid = yield* Effect.flip(compileSite(root))

      expect(invalid.message).toContain("stato.config.ts")
      expect(invalid.message).toContain("title")
    }).pipe(Effect.provide(testLayer))
  },
)

it.effect(
  "identifies the source file and misspelled field when loading consumer configuration",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-invalid-config-")
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Docs"},navigaton:[]}',
      )
      const failure = yield* compileSite(root).pipe(Effect.flip)
      expect(failure.message).toContain(join(root, "stato.config.ts"))
      expect(failure.message).toContain("navigaton")
    }).pipe(Effect.provide(testLayer))
  },
)

it.effect(
  "publishes and watches explicitly mounted sibling guides",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-content-mounts-")
      const site = join(root, "docs")
      const alpha = join(root, "alpha/guides")
      const beta = join(root, "beta/guides")
      const configuration = join(site, "stato.config.ts")
      const writeConfig = (base: string, betaRoute = "/beta/") => {
        return fileSystem.writeFileString(
          configuration,
          `export default ${JSON.stringify({
            site: { title: "Mounted handbook" },
            base,
            contentMounts: [
              { package: "@test/alpha", directory: "../alpha/guides", route: "/alpha/" },
              { package: "@test/beta", directory: "../beta/guides", route: betaRoute },
            ],
          })}`,
        )
      }

      yield* Effect.forEach([site, alpha, beta], (directory) => {
        return fileSystem.makeDirectory(directory, { recursive: true })
      })
      yield* fileSystem.writeFileString(
        join(alpha, "install.md"),
        "---\ntitle: Alpha install\nguideKey: install\n---\n[Setup](./setup.md#start)",
      )
      yield* fileSystem.writeFileString(
        join(alpha, "setup.md"),
        "---\ntitle: Alpha setup\n---\n## Start",
      )
      yield* fileSystem.writeFileString(
        join(beta, "setup.md"),
        "---\ntitle: Beta setup\n---\n## Start",
      )
      yield* fileSystem.writeFileString(
        join(beta, "install.md"),
        "---\ntitle: Beta install\nguideKey: install\n---\n[Setup](./setup.md#start)",
      )
      yield* fileSystem.writeFileString(
        join(beta, "draft.md"),
        "---\ntitle: Beta draft\ndraft: true\n---",
      )

      yield* Effect.forEach(["/", "/manual/"], (base) => {
        return Effect.gen(function* () {
          yield* writeConfig(base)
          yield* Effect.tryPromise(() => {
            return build({ root: site, configFile: false, logLevel: "silent", plugins: [stato()] })
          })

          const alphaHtml = yield* fileSystem.readFileString(
            join(site, "dist/alpha/install/index.html"),
          )
          const betaMarkdown = yield* fileSystem.readFileString(
            join(site, "dist/beta/install/index.md"),
          )
          const inventory = yield* fileSystem.readFileString(join(site, "dist/stato-urls.json"))

          expect(alphaHtml).toContain(`href="${base}alpha/setup/#start"`)
          expect(betaMarkdown).toContain(`(${base}beta/setup/#start)`)
          expect(inventory).toContain("guide:package:%40test%2Falpha:install")
          expect(inventory).toContain("guide:package:%40test%2Fbeta:install")
          expect(yield* fileSystem.exists(join(site, "dist/beta/draft/index.html"))).toBe(false)
        })
      })

      yield* writeConfig("/manual/", "/alpha/")
      const conflict = yield* Effect.flip(compileSite(site))

      expect(conflict.message).toContain(join(alpha, "install.md"))
      expect(conflict.message).toContain(join(beta, "install.md"))
      expect(conflict.message).toContain("Duplicate route")
      yield* writeConfig("/manual/")

      const server = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return createServer({
            root: site,
            configFile: false,
            logLevel: "silent",
            plugins: [stato()],
            optimizeDeps: { noDiscovery: true, include: [] },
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
      const address = server.httpServer?.address()

      if (!address || typeof address === "string") {
        return yield* Effect.die("Expected a listening server")
      }

      const read = (route: string) => {
        return fetch(`http://127.0.0.1:${address.port}/manual/${route}`)
      }
      const guide = join(beta, "install.md")
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            async () => {
              return (await read("beta/install/")).text()
            },
            { timeout: 10000 },
          )
          .toContain("Beta install")
      })
      yield* fileSystem.writeFileString(guide, "---\ntitle: Edited beta\nguideKey: install\n---")
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            async () => {
              return (await read("beta/install/")).text()
            },
            { timeout: 10000 },
          )
          .toContain("Edited beta")
      })
      yield* fileSystem.remove(guide)
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            async () => {
              return (await read("beta/install/")).status
            },
            { timeout: 10000 },
          )
          .toBe(404)
      })
      yield* fileSystem.writeFileString(guide, "---\ntitle: Recreated beta\n---")
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            async () => {
              return (await read("beta/install/")).text()
            },
            { timeout: 10000 },
          )
          .toContain("Recreated beta")
      })
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)
