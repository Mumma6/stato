import { assert, it } from "@effect/vitest"
import { compareUrlInventories, type UrlInventory } from "../src/index.js"

it("suggests stable moves and unique heading replacements, and records explicit exceptions", () => {
  const anchors = [
    { id: "overview", label: "Overview", kind: "heading", aliases: [] },
    { id: "old-title", label: "Configure", kind: "heading", aliases: [] },
    { id: "legacy-panel", label: "Panel", kind: "layout", aliases: [] },
  ] as const
  const previous = {
    version: 1,
    base: "/",
    pages: [
      {
        route: "/old/",
        identity: "schema:Config",
        title: "Configuration",
        aliases: [],
        anchors,
      },
    ],
  } as const satisfies UrlInventory
  const current = {
    version: 1,
    base: "/",
    pages: [
      {
        ...previous.pages[0],
        route: "/current/",
        anchors: [anchors[0], { ...anchors[1], id: "configure" }],
      },
    ],
  } as const satisfies UrlInventory
  const moved = compareUrlInventories(previous, current)

  assert.deepInclude(moved, { code: "missing-route", address: "/old/", suggestion: "/current/" })
  assert.deepInclude(moved, {
    code: "missing-anchor",
    address: "/old/#old-title",
    kind: "heading",
    suggestion: "/current/#configure",
  })
  const preserved = compareUrlInventories(
    previous,
    {
      ...current,
      pages: [
        {
          ...current.pages[0],
          aliases: ["/old/"],
          anchors: [anchors[0], { ...anchors[1], id: "configure", aliases: ["old-title"] }],
        },
      ],
    },
    { "/old/#legacy-panel": "The foreign layout panel was removed." },
  )

  assert.deepEqual(preserved, [
    {
      code: "missing-anchor",
      address: "/old/#legacy-panel",
      kind: "layout",
      exception: "The foreign layout panel was removed.",
    },
  ])
})

it("leaves ambiguous heading matches for an author to resolve", () => {
  const prior = {
    version: 1,
    base: "/",
    pages: [
      {
        route: "/guide/",
        identity: "guide.md",
        title: "Guide",
        aliases: [],
        anchors: [{ id: "setup", label: "Setup", kind: "heading", aliases: [] }],
      },
    ],
  } as const satisfies UrlInventory
  const updated = {
    ...prior,
    pages: [
      {
        ...prior.pages[0],
        anchors: [
          { ...prior.pages[0].anchors[0], id: "setup-linux" },
          { ...prior.pages[0].anchors[0], id: "setup-macos" },
        ],
      },
    ],
  } satisfies UrlInventory

  assert.deepEqual(compareUrlInventories(prior, updated), [
    { code: "missing-anchor", address: "/guide/#setup", kind: "heading" },
  ])
})
