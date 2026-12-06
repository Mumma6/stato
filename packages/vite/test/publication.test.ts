import { createHash } from "node:crypto"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { build, createServer } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

it.effect("rejects all-draft production output while preserving draft preview and recovery", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-draft-publication-")

    yield* fileSystem.makeDirectory(join(root, "content"))
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"Draft project"},search:false}',
    )
    yield* fileSystem.writeFileString(
      join(root, "content/index.md"),
      "---\ntitle: Work in progress\ndraft: true\n---\n## Draft content",
    )
    const failure = yield* Effect.flip(compileSite(root))

    expect(failure.message).toContain(root)
    expect(failure.message).toContain("No published documentation pages")
    expect(failure.message).toContain("draft: false")
    const development = yield* compileSite(root, {}, true)

    expect(development.index.documents).toHaveLength(1)
    expect(development.assets[0]?.html).toContain("Draft · Development preview")
    const built = yield* Effect.flip(
      Effect.tryPromise(() => {
        return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
      }),
    )

    expect(String(built.cause)).toContain("No published documentation pages")
    expect(yield* fileSystem.exists(join(root, "dist/404.html"))).toBe(false)
    yield* fileSystem.writeFileString(
      join(root, "content/index.md"),
      "---\ntitle: Published\ndraft: false\n---\nReady to read",
    )
    const recovered = yield* compileSite(root)

    expect(recovered.index.documents).toHaveLength(1)
    expect(recovered.assets[0]?.html).toContain("Ready to read")
  }).pipe(Effect.provide(testLayer))
})

it.effect("applies the same publication requirement to a reference-only site", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-reference-publication-")
    const source = fileURLToPath(import.meta.resolve("effect"))

    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"References"},references:"references.ts"}',
    )
    yield* fileSystem.writeFileString(
      join(root, "references.ts"),
      `import {Schema} from ${JSON.stringify(source)}; export default {schemas:[{name:"Draft",title:"Draft",route:"/draft/",schema:Schema.String,draft:true}]}`,
    )
    const failure = yield* Effect.flip(compileSite(root))

    expect(failure.message).toContain("No published documentation pages")
    const development = yield* compileSite(root, {}, true)

    expect(development.index.documents).toHaveLength(1)
    expect(development.assets[0]?.html).toContain("Draft · Development preview")
    yield* fileSystem.writeFileString(
      join(root, "references.ts"),
      `import {Schema} from ${JSON.stringify(source)}; export default {schemas:[{name:"Published",title:"Published",route:"/reference/",schema:Schema.String}]}`,
    )
    const recovered = yield* compileSite(root)

    expect(recovered.index.documents).toHaveLength(1)
    expect(recovered.assets[0]?.fileName).toBe("reference/index.html")
  }).pipe(Effect.provide(testLayer))
})

it.effect(
  "publishes only referenced mount assets and recovers when a file is renamed",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-mounted-assets-")
      const docs = join(root, "docs")
      const alpha = join(root, "alpha")
      const beta = join(root, "beta")
      const guide = join(alpha, "index.md")
      const imagePath = join(alpha, "logo.svg")
      const renamed = join(alpha, "renamed.svg")
      const alphaImage = '<svg xmlns="http://www.w3.org/2000/svg"><title>Alpha</title></svg>'
      const betaImage = '<svg xmlns="http://www.w3.org/2000/svg"><title>Beta</title></svg>'
      const guideSource = (image: string) => {
        return `---\ntitle: Alpha\n---\n\n![Alpha](${image}?v=1#icon)\n\n[Download](./sample.zip)\n\n![Public](./shared.svg)\n`
      }

      yield* Effect.forEach([join(docs, "public/alpha"), alpha, beta], (directory) => {
        return fileSystem.makeDirectory(directory, { recursive: true })
      })
      yield* fileSystem.writeFileString(
        join(docs, "stato.config.ts"),
        `export default {
      site: { title: "Mounted assets" }, base: "/manual/",
      contentMounts: [
        { package: "alpha", directory: "../alpha", route: "/alpha/" },
        { package: "beta", directory: "../beta", route: "/beta/" }
      ]
    }`,
      )
      yield* fileSystem.writeFileString(guide, guideSource("./logo.svg"))
      yield* fileSystem.writeFileString(
        join(beta, "index.md"),
        "---\ntitle: Beta\n---\n\n![Beta](./logo.svg)",
      )
      yield* fileSystem.writeFileString(imagePath, alphaImage)
      yield* fileSystem.writeFileString(join(beta, "logo.svg"), betaImage)
      yield* fileSystem.writeFileString(join(docs, "public/alpha/shared.svg"), betaImage)
      yield* fileSystem.writeFileString(join(alpha, "shared.svg"), alphaImage)
      yield* fileSystem.writeFileString(join(alpha, "unreferenced.svg"), alphaImage)
      const download = new Uint8Array([0x50, 0x4b, 0, 0xff])
      yield* fileSystem.writeFile(join(alpha, "sample.zip"), download)

      const buildSite = Effect.tryPromise(() => {
        return build({ root: docs, configFile: false, logLevel: "silent", plugins: [stato()] })
      })
      yield* buildSite
      const alphaHtml = yield* fileSystem.readFileString(join(docs, "dist/alpha/index.html"))
      const betaHtml = yield* fileSystem.readFileString(join(docs, "dist/beta/index.html"))
      const markdown = yield* fileSystem.readFileString(join(docs, "dist/alpha/index.md"))
      const assetName = (html: string, extension: string) => {
        return (
          html.match(new RegExp(`/manual/(_stato-mount-assets/[a-f0-9]+\\.${extension})`))?.[1] ??
          ""
        )
      }
      const alphaAsset = assetName(alphaHtml, "svg")
      const betaAsset = assetName(betaHtml, "svg")
      const checksum = (value: string | Uint8Array) => {
        return createHash("sha256").update(value).digest("hex")
      }

      expect(alphaAsset).not.toBe(betaAsset)
      expect(markdown).toContain(`/manual/${alphaAsset}?v=1#icon`)
      expect(alphaHtml).toContain('src="/manual/alpha/shared.svg"')
      expect(checksum(yield* fileSystem.readFile(join(docs, "dist", alphaAsset)))).toBe(
        checksum(alphaImage),
      )
      expect(checksum(yield* fileSystem.readFile(join(docs, "dist", betaAsset)))).toBe(
        checksum(betaImage),
      )
      expect(
        checksum(yield* fileSystem.readFile(join(docs, "dist", assetName(alphaHtml, "zip")))),
      ).toBe(checksum(download))
      expect(yield* fileSystem.readDirectory(join(docs, "dist/_stato-mount-assets"))).toHaveLength(
        3,
      )

      const reserved = join(docs, "public/_STATO-MOUNT-ASSETS")
      yield* fileSystem.makeDirectory(reserved)
      yield* fileSystem.writeFileString(join(reserved, "file.txt"), "occupied")
      expect((yield* Effect.flip(compileSite(docs))).message).toContain(
        "reserved mounted asset directory",
      )
      yield* fileSystem.remove(reserved, { recursive: true })
      yield* fileSystem.writeFileString(guide, guideSource("../beta/logo.svg"))
      expect((yield* Effect.flip(compileSite(docs))).message).toContain("escapes")
      const symlink = join(alpha, "escape.svg")
      yield* fileSystem.symlink(join(beta, "logo.svg"), symlink)
      yield* fileSystem.writeFileString(guide, guideSource("./escape.svg"))
      expect((yield* Effect.flip(compileSite(docs))).message).toContain("Symbolic links")
      yield* fileSystem.writeFileString(guide, guideSource("./logo.svg"))

      const server = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return createServer({
            root: docs,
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

      const read = async (route: string) => {
        const response = await fetch(`http://127.0.0.1:${address.port}/manual/${route}`)
        return { content: await response.text(), mediaType: response.headers.get("content-type") }
      }

      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return read(alphaAsset)
            },
            { timeout: 10000 },
          )
          .toEqual({ content: alphaImage, mediaType: "image/svg+xml" })
      })
      const updatedImage = alphaImage.replace("Alpha", "Updated")
      yield* fileSystem.writeFileString(imagePath, updatedImage)
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return read(alphaAsset)
            },
            { timeout: 10000 },
          )
          .toEqual({ content: updatedImage, mediaType: "image/svg+xml" })
      })
      yield* fileSystem.rename(imagePath, renamed)
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            async () => {
              return (await read("alpha/")).content
            },
            { timeout: 10000 },
          )
          .toContain("new ErrorOverlay")
      })
      expect((yield* Effect.flip(compileSite(docs))).message).toContain(guide)
      yield* fileSystem.writeFileString(imagePath, updatedImage)
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            async () => {
              return (await read("alpha/")).content.includes("new ErrorOverlay")
            },
            { timeout: 10000 },
          )
          .toBe(false)
      })
      yield* fileSystem.remove(imagePath)
      yield* fileSystem.writeFileString(guide, guideSource("./renamed.svg"))
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            async () => {
              return (await read("alpha/")).content.includes("new ErrorOverlay")
            },
            { timeout: 10000 },
          )
          .toBe(false)
      })
      yield* buildSite
      const rebuilt = yield* fileSystem.readFileString(join(docs, "dist/alpha/index.html"))
      const renamedAsset = assetName(rebuilt, "svg")

      expect(renamedAsset).not.toBe(alphaAsset)
      expect(checksum(yield* fileSystem.readFile(join(docs, "dist", renamedAsset)))).toBe(
        checksum(updatedImage),
      )
      expect(yield* fileSystem.exists(join(docs, "dist", alphaAsset))).toBe(false)
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.effect(
  "publishes escaped social metadata for canonical guides and references",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-social-preview-")
      const effect = fileURLToPath(import.meta.resolve("effect"))
      const write = (file: string, value: string) => {
        return fileSystem.writeFileString(join(root, file), value)
      }
      const configure = (url?: string, socialImage?: string) => {
        return write(
          "stato.config.ts",
          `export default ${JSON.stringify({
            site: { title: "Social Manual", url, socialImage },
            base: "/manual/",
            enhanceContent: false,
            references: "references.ts",
            aliases: { "/old/": "/override/" },
          })}`,
        )
      }

      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* write("package.json", '{"type":"module"}')
      yield* write(
        "content/index.md",
        '---\ntitle: Share "A" & <B>\ndescription: Review "A" & <B>\n---\n',
      )
      yield* write(
        "content/override.md",
        "---\ntitle: Override\nsocialImage: /cards/guide.png\n---\n",
      )
      yield* write("content/private.md", "---\ntitle: Unpublished\ndraft: true\n---\n")
      yield* write(
        "references.ts",
        `import { Schema } from ${JSON.stringify(effect)}
      export default { schemas: [
        { name: "Inherited", title: "Inherited reference", route: "/reference/inherited/", schema: Schema.String },
        { name: "Override", title: "Override reference", route: "/reference/override/", schema: Schema.String,
          socialImage: "https://cdn.example.test/ref.png?width=600&height=300" }
      ] }`,
      )

      const buildSite = Effect.tryPromise(() => {
        return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
      })
      const headFor = Effect.fnUntraced(function* (route: string) {
        const html = yield* fileSystem.readFileString(join(root, "dist", route, "index.html"))
        const { document } = yield* windowFor(html)
        assert.strictEqual(document.querySelectorAll("script").length, 0)
        return document.head
      })
      const meta = (head: import("happy-dom").HTMLHeadElement, name: string) => {
        return head
          .querySelector(`meta[property="${name}"], meta[name="${name}"]`)
          ?.getAttribute("content")
      }

      yield* configure("https://docs.example.test", "/cards/default.png")
      yield* buildSite
      const home = yield* headFor("")
      assert.strictEqual(meta(home, "og:title"), 'Share "A" & <B>')
      assert.strictEqual(meta(home, "twitter:title"), 'Share "A" & <B>')
      assert.strictEqual(meta(home, "og:description"), 'Review "A" & <B>')
      assert.strictEqual(meta(home, "twitter:description"), 'Review "A" & <B>')
      assert.strictEqual(meta(home, "og:type"), "website")
      assert.strictEqual(
        meta(home, "og:image"),
        "https://docs.example.test/manual/cards/default.png",
      )
      assert.strictEqual(meta(home, "twitter:card"), "summary_large_image")

      yield* Effect.forEach(["override", "old"], (route) => {
        return Effect.gen(function* () {
          const head = yield* headFor(route)
          assert.strictEqual(
            meta(head, "og:image"),
            "https://docs.example.test/manual/cards/guide.png",
          )
          assert.strictEqual(
            meta(head, "twitter:image"),
            "https://docs.example.test/manual/cards/guide.png",
          )
          assert.strictEqual(meta(head, "og:url"), "https://docs.example.test/manual/override/")
          assert.strictEqual(
            head.querySelector('link[rel="canonical"]')?.getAttribute("href"),
            meta(head, "og:url"),
          )
        })
      })
      assert.strictEqual(
        meta(yield* headFor("reference/inherited"), "og:image"),
        "https://docs.example.test/manual/cards/default.png",
      )
      assert.strictEqual(
        meta(yield* headFor("reference/override"), "og:image"),
        "https://cdn.example.test/ref.png?width=600&height=300",
      )
      assert.isFalse(yield* fileSystem.exists(join(root, "dist/private/index.html")))
      const development = yield* compileSite(root, {}, true)
      const draft =
        development.assets.find(({ fileName }) => {
          return fileName === "private/index.html"
        })?.html ?? ""
      assert.include(draft, 'content="noindex"')
      assert.notInclude(draft, 'property="og:')
      assert.notInclude(draft, 'name="twitter:')

      yield* configure("https://docs.example.test")
      yield* buildSite
      const summary = yield* headFor("")
      assert.strictEqual(meta(summary, "twitter:card"), "summary")
      assert.isUndefined(meta(summary, "og:image"))
      assert.isUndefined(meta(summary, "twitter:image"))

      yield* configure(undefined, "/cards/default.png")
      yield* buildSite
      const noOrigin = yield* headFor("reference/override")
      assert.isNull(noOrigin.querySelector('meta[property^="og:"], meta[name^="twitter:"]'))

      yield* configure("https://docs.example.test", "//untrusted.example/test.png")
      assert.include((yield* Effect.flip(compileSite(root))).message, "socialImage")
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)
