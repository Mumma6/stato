import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Array, Effect, HashSet, Option } from "effect"
import { build } from "vite"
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
        'import { title } from "./identity"; export default { site: { title }, base: "/docs/" }',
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
