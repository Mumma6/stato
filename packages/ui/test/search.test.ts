import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Router } from "effect/ui"

import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { SearchPage, SearchRoute } from "../src/index.js"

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

    expect(router.location().url).toContain("q=schema")
    yield* scene.type(HtmlLocator.role("searchbox", { name: "Search pages" }), "unknown")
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
