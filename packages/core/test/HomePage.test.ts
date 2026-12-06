import { expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { buildDocumentIndex, type Document, homePageFor } from "../src/index.js"

const document = (route: string, draft = false): Document => {
  return {
    id: route,
    route,
    source: route,
    metadata: { title: route, draft },
    headings: [],
    links: [],
    text: route,
  }
}

it.effect("chooses a real published home through root, navigation and document fallbacks", () => {
  return Effect.gen(function* () {
    const candidates = [document("/a/"), document("/z/"), document("/")]
    const navigation = [{ title: "Start", pages: ["/z/", "/a/"] }]
    const root = yield* buildDocumentIndex(candidates, { base: "/", navigation })

    expect(Option.getOrThrow(homePageFor(root)).route).toBe("/")

    const withoutRoot = yield* buildDocumentIndex(
      [document("/a/"), document("/z/"), document("/", true)],
      { base: "/", navigation },
    )

    expect(Option.getOrThrow(homePageFor(withoutRoot)).route).toBe("/z/")

    const unlisted = yield* buildDocumentIndex([document("/z/"), document("/a/")], {
      base: "/",
      navigation: { discover: false },
    })

    expect(Option.getOrThrow(homePageFor(unlisted)).route).toBe("/a/")

    const empty = yield* buildDocumentIndex([], { base: "/" })

    expect(Option.isNone(homePageFor(empty))).toBe(true)
  })
})
