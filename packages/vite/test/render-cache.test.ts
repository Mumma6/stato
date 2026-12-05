import { join } from "node:path"
import { assert, it } from "@effect/vitest"
import { Effect, Ref } from "effect"
import { compileSite, compileWithCache, type RenderCache } from "../src/compile.js"
import { fixture, testLayer } from "./fixtures.js"

it.effect(
  "a warm edit, backlink change and global navigation change match fresh rendered output",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-render-cache-")
      yield* fileSystem.makeDirectory(join(root, "content"))
      const cache = yield* Ref.make<RenderCache | undefined>(undefined)
      const cached = compileWithCache(root, {}, true, undefined, cache)
      const config = join(root, "stato.config.ts")
      const guide = join(root, "content/guide.md")
      const original = "---\ntitle: Guide\n---\n## Start\n"
      yield* fileSystem.writeFileString(
        config,
        'export default {site: {title: "Original"},base:"/docs/"}',
      )
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Home\n---\n## Welcome\n",
      )
      yield* fileSystem.writeFileString(guide, original)
      yield* cached

      const compare = Effect.gen(function* () {
        const warm = yield* cached
        const fresh = yield* compileSite(root, {}, true)
        assert.deepEqual(warm.assets, fresh.assets)
      })

      yield* fileSystem.writeFileString(guide, `${original}\n[Home](./index.md#welcome)`)
      yield* compare
      yield* fileSystem.writeFileString(guide, original.replace("title: Guide", "title: Renamed"))
      yield* compare
      yield* fileSystem.writeFileString(
        config,
        'export default {site: {title:"New",url:"https://example.com"},base:"/manual/"}',
      )
      yield* compare
      yield* fileSystem.remove(guide)
      yield* compare
    }).pipe(Effect.provide(testLayer))
  },
)
