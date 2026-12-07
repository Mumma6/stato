// @vitest-environment happy-dom

import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Router } from "effect/ui"
import { ssr } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { SearchPage, SearchRoute } from "../src/index.js"

it.effect("adopts routed search state with the native server and hydration runtimes", () => {
  return Effect.gen(function* () {
    const result = yield* ssr(
      SearchPage,
      {
        siteTitle: "Documentation",
        identity: { release: { channel: "release", package: "stato-docs", version: "1.0.0" } },
        home: "/",
        base: "/",
        route: yield* Router.currentRoute(SearchRoute),
        entries: [],
      },
      { static: true },
    )

    expect(result.container.querySelector("footer a")?.textContent).toBe("stato-docs v1.0.0")
    expect(result.adopted).toContain("/SearchPage")
    expect(result.container.querySelector("input")?.value).toBe("Schema & errors")
    expect(result.container.querySelector('[role="status"]')?.textContent).toBe("0 results")
  }).pipe(
    Effect.provide(Router.memory({ routes: SearchRoute, url: "/search?q=Schema%20%26%20errors" })),
    Effect.provide(TestHost.layer()),
  )
})

it.effect(
  "keeps the complete directory and JavaScript requirement in the static search page",
  () => {
    return Effect.gen(function* () {
      const result = yield* ssr(
        SearchPage,
        {
          siteTitle: "Documentation",
          home: "/",
          base: "/",
          route: SearchRoute.Search({}),
          entries: [
            {
              id: "guide",
              title: "Getting started",
              url: "/guide/",
              description: "Start here",
              text: "Markdown",
              headings: [],
            },
          ],
        },
        { static: true },
      )

      expect(result.html).toContain("Filtering requires JavaScript")
      expect(result.container.querySelector('a[href="/guide/"]')?.textContent).toBe(
        "Getting started",
      )
    }).pipe(
      Effect.provide(Router.memory({ routes: SearchRoute, url: "/search" })),
      Effect.provide(TestHost.layer()),
    )
  },
)
