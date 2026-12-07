import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Router } from "effect/ui"

import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { SearchPage, SearchRoute } from "../src/index.js"

import { isSearchShortcut, searchReturnAddress } from "../src/SearchShortcut.js"

it.effect("filters search through the actual input and announces empty and matching states", () => {
  return Effect.gen(function* () {
    const scene = yield* HtmlPlay.make(SearchPage, {
      siteTitle: "Stato",
      home: "/docs/guide/",
      base: "/docs/",
      route: SearchRoute.Search({}),
      entries: [
        {
          id: "guide",
          title: "Getting started",
          url: "/docs/guide/",
          description: "Install Stato",
          text: "Write Markdown",
          headings: [],
        },
        {
          id: "schema",
          title: "User schema",
          url: "/docs/user/",
          description: "User fields",
          text: "Name and email",
          headings: [],
        },
      ],
    })

    yield* scene.expect(HtmlLocator.role("link", { name: "Getting started" })).toExist()
    yield* scene.type(HtmlLocator.role("searchbox", { name: "Search pages" }), "schema")
    yield* scene
      .expect(HtmlLocator.role("link", { name: "User schema" }))
      .toHaveAttribute("href", "/docs/user/")
    yield* scene.expect(HtmlLocator.role("status")).toHaveText("1 result")
    yield* scene.expect(HtmlLocator.role("link", { name: "Getting started" })).toBeAbsent()

    const router = yield* Router.Router

    yield* router.push(
      SearchRoute.Search({
        search: {
          q: "schema",
          package: "@test/sdk",
          section: "sdk",
          release: "2.0",
          locale: "sv",
          wider: "1",
        },
      }),
    )
    yield* scene.type(HtmlLocator.role("searchbox", { name: "Search pages" }), "unknown")
    const scoped = new URL(router.location().url, "https://example.test")
    expect(Object.fromEntries(scoped.searchParams)).toEqual({
      q: "unknown",
      package: "@test/sdk",
      section: "sdk",
      release: "2.0",
      locale: "sv",
      wider: "1",
    })
    yield* router.back
    expect(router.location().url).toContain("q=schema")
    expect(router.location().url).not.toContain("section=")
    yield* router.forward
    expect(router.location().url).toContain("section=sdk")

    yield* scene.expect(HtmlLocator.role("status")).toHaveText("0 results")
    yield* scene.expect(Locator.text("No matching pages. Try a different word.")).toExist()
    yield* scene.type(HtmlLocator.role("searchbox", { name: "Search pages" }), "")
    yield* scene.expect(HtmlLocator.role("link", { name: "Getting started" })).toExist()
    expect(router.location().url).not.toContain("q=")
  }).pipe(
    Effect.provide(Router.memory({ routes: SearchRoute, url: "/search/" })),
    Effect.provide(TestHost.layer()),
  )
})

it.effect("reads encoded queries and follows browser-style back and forward navigation", () => {
  return Effect.gen(function* () {
    const query = "Schema + errors & åäö"

    const scene = yield* HtmlPlay.make(SearchPage, {
      siteTitle: "Stato",
      home: "/docs/guide/",
      base: "/",
      route: yield* Router.currentRoute(SearchRoute),
      entries: [],
    })
    yield* scene.expect(HtmlLocator.role("searchbox", { name: "Search pages" })).toHaveValue(query)

    const router = yield* Router.Router

    yield* router.push(SearchRoute.Search({ search: { q: "second" } }))
    yield* scene
      .expect(HtmlLocator.role("searchbox", { name: "Search pages" }))
      .toHaveValue("second")
    yield* router.back
    yield* scene.expect(HtmlLocator.role("searchbox", { name: "Search pages" })).toHaveValue(query)
    yield* router.forward
    yield* scene
      .expect(HtmlLocator.role("searchbox", { name: "Search pages" }))
      .toHaveValue("second")
  }).pipe(
    Effect.provide(
      Router.memory({
        routes: SearchRoute,
        url: `/search?q=${encodeURIComponent("Schema + errors & åäö")}`,
      }),
    ),
    Effect.provide(TestHost.layer()),
  )
})

it("accepts only the local guide as a shortcut return address", () => {
  const search = new URL("https://example.test/manual/v2/search/?section=sdk")
  search.searchParams.set("from", "/manual/v2/sdk/#rotate")
  expect(searchReturnAddress(search, "/manual/v2/")?.href).toBe(
    "https://example.test/manual/v2/sdk/#rotate",
  )

  for (const address of [
    "//elsewhere.test/manual/v2/sdk/",
    "/manual/v1/sdk/",
    "/manual/v2/search/?q=sdk",
    "/manual/v2/../v1/sdk/",
    "/\\elsewhere.test/manual/v2/sdk/",
  ]) {
    search.searchParams.set("from", address)

    expect(searchReturnAddress(search, "/manual/v2/")).toBeUndefined()
  }
  expect(
    isSearchShortcut({
      key: "k",
      ctrlKey: true,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      repeat: false,
      defaultPrevented: false,
      isComposing: false,
      target: null,
    }),
  ).toBe(true)
})
