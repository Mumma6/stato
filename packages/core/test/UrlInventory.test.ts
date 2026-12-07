import { assert, it } from "@effect/vitest"
import { compareDeclarationSnapshots } from "@stato/core/declaration-comparison"
import { Effect, HashMap, Schema } from "effect"
import {
  buildDocumentIndex,
  compareUrlInventories,
  type Document,
  editionDeclarationTarget,
  editionPageAt,
  migrationPreviewFor,
  PreviewOrigin,
  UrlBaseline,
  type UrlInventory,
  urlInventoryFor,
} from "../src/index.js"

it("audits slashless imported routes and rejects malformed keys instead of dropping them", () => {
  const baseline = Schema.decodeUnknownSync(UrlBaseline)({ "/docs/introduction": ["missing"] })
  const current = {
    version: 1,
    base: "/",
    pages: [
      {
        route: "/docs/introduction/",
        identity: "introduction.md",
        title: "Introduction",
        aliases: [],
        anchors: [],
      },
    ],
  } satisfies UrlInventory

  assert.deepEqual(compareUrlInventories(baseline, current), [
    { code: "missing-anchor", address: "/docs/introduction#missing" },
  ])
  assert.throws(() => {
    return Schema.decodeUnknownSync(UrlBaseline)({ "docs/introduction": ["missing"] })
  }, /Use a public route starting with/)
})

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

it.effect("correlates keyed guides across moves and keeps legacy source identities", () => {
  return Effect.gen(function* () {
    const oldGuide: Document = {
      id: "markdown:install.md",
      source: "install.md",
      route: "/install/",
      guideKey: "install",
      metadata: { title: "Install" },
      headings: [{ id: "setup", text: "Setup", level: 2 }],
      links: [],
      text: "",
    }
    const movedGuide = {
      ...oldGuide,
      id: "markdown:setup.md",
      source: "setup.md",
      route: "/setup/",
    }
    const legacy = { ...oldGuide, id: "legacy", source: "legacy.md", route: "/legacy/" }
    const { guideKey: _key, ...unkeyed } = legacy
    const before = yield* buildDocumentIndex([oldGuide, unkeyed], { base: "/manual/" })
    const after = yield* buildDocumentIndex([movedGuide, unkeyed], { base: "/manual/" })
    const baseline = urlInventoryFor(before, "/manual/", HashMap.empty())
    const current = urlInventoryFor(after, "/manual/", HashMap.empty())

    assert.strictEqual(current.pages[0]?.identity, "legacy.md")
    const findings = compareUrlInventories(baseline, current)

    assert.deepInclude(findings, {
      code: "missing-route",
      address: "/manual/install/",
      suggestion: "/manual/setup/",
    })
    assert.deepInclude(findings, {
      code: "missing-anchor",
      address: "/manual/install/#setup",
      kind: "heading",
      suggestion: "/manual/setup/#setup",
    })

    const duplicate = yield* Effect.flip(
      buildDocumentIndex([oldGuide, movedGuide], { base: "/manual/" }),
    )
    assert.include(duplicate.message, "setup.md: route install")
    assert.include(duplicate.message, "Duplicate guide key also belongs to install.md")
  })
})

it("reports alias copies, preserved fragments, exceptions, and unresolved bookmarks under the base", () => {
  const anchors = [
    { id: "installed", label: "Install", kind: "heading", aliases: ["setup"] },
    { id: "new-name", label: "Upgrade", kind: "heading", aliases: [] },
  ] as const
  const previous = {
    version: 1,
    base: "/manual/",
    pages: [
      {
        identity: "guide:install",
        route: "/old/",
        title: "Install",
        aliases: [],
        anchors: [
          { ...anchors[0], id: "setup", aliases: [] },
          { ...anchors[1], id: "old-name" },
          { id: "gone", label: "Removed", kind: "heading", aliases: [] },
        ],
      },
    ],
  } as const satisfies UrlInventory
  const current = {
    ...previous,
    pages: [{ ...previous.pages[0], route: "/guide/", aliases: ["/old/"], anchors }],
  } as const satisfies UrlInventory
  const exceptions = { "/manual/old/#gone": "The old section was retired." }
  const findings = compareUrlInventories(previous, current, exceptions)
  const report = migrationPreviewFor(previous, current, exceptions, "https://preview.example.test/")

  assert.deepEqual(report.routes, [
    {
      address: "/manual/old/",
      preview: "https://preview.example.test/manual/old/",
      delivery: "static-copy",
      canonical: "https://preview.example.test/manual/guide/",
      fragments: [
        {
          fragment: "setup",
          preview: "https://preview.example.test/manual/old/#setup",
          status: "preserved",
        },
        {
          fragment: "old-name",
          preview: "https://preview.example.test/manual/old/#old-name",
          status: "unresolved",
          suggestedPreview: "https://preview.example.test/manual/guide/#new-name",
        },
        {
          fragment: "gone",
          preview: "https://preview.example.test/manual/old/#gone",
          status: "excepted",
          exception: "The old section was retired.",
        },
      ],
    },
  ])
  assert.deepEqual(report.aliases, [
    {
      preview: "https://preview.example.test/manual/old/",
      canonical: "https://preview.example.test/manual/guide/",
      delivery: "static-copy",
    },
  ])
  assert.equal(report.httpRedirects, "verify-on-host")
  assert.equal(
    findings.filter(({ exception }) => {
      return exception === undefined
    }).length,
    1,
  )
  assert.equal(
    migrationPreviewFor(previous, current, exceptions).routes[0]?.preview,
    "/manual/old/",
  )
  assert.isFalse(Schema.is(PreviewOrigin)("https://preview.example.test/manual/"))
})

it.effect(
  "joins published declaration identities across moves and keeps observed changes directional",
  () => {
    return Effect.gen(function* () {
      const owner = "@example/library"
      const guideKey = { package: owner, kind: "guide", name: "install", path: [], side: "none" }
      const schemaKey = {
        package: owner,
        kind: "schema",
        name: "Input",
        path: [{ kind: "field", key: "name" }],
        side: "encoded",
      }
      const guide = {
        key: guideKey,
        citation: { route: "/old/" },
        evidence: [
          { kind: "authored", basis: "markdown", location: { kind: "source", path: "old.md" } },
        ],
        facts: [],
      }
      const field = {
        key: schemaKey,
        citation: { route: "/reference/input/", fragment: "field-name" },
        description: "A display name.",
        evidence: [{ kind: "declared", basis: "effect-schema" }],
        facts: [{ kind: "schema-field", displayType: "string", required: true, constraints: [] }],
      }
      const removed = {
        ...guide,
        key: { ...guideKey, name: "retired" },
        citation: { route: "/retired/" },
      }
      const redacted = {
        ...field,
        key: { ...schemaKey, name: "Redacted" },
        citation: { route: "/reference/redacted/", fragment: "field-name" },
      }
      const edge = {
        from: guideKey,
        role: "mentions",
        slot: ["input"],
        to: { kind: "selected", key: schemaKey },
        citation: guide.citation,
        evidence: guide.evidence,
      }
      const snapshot = (
        release: string,
        records: ReadonlyArray<unknown>,
        edges: ReadonlyArray<unknown>,
      ) => {
        return {
          version: 1,
          format: "stato-declarations",
          packages: [{ name: owner, release: { state: "known", value: release } }],
          records,
          edges,
        }
      }
      const moved = { ...guide, citation: { route: "/new/" } }
      const baseline = snapshot(
        "1.0.0",
        [field, removed, guide, redacted],
        [edge, { ...edge, role: "embeds" }],
      )
      const candidate = snapshot(
        "1.1.0",
        [
          moved,
          { ...redacted, facts: [{ kind: "schema-limit", reason: "Type is unobserved." }] },
          { ...field, description: "A preferred display name." },
        ],
        [
          { ...edge, role: "embeds", citation: moved.citation },
          { ...edge, citation: moved.citation },
        ],
      )

      const forward = yield* compareDeclarationSnapshots(baseline, candidate, owner)
      assert.strictEqual(forward.before, "1.0.0")
      assert.strictEqual(forward.after, "1.1.0")
      assert.deepEqual(
        forward,
        yield* compareDeclarationSnapshots(
          { ...baseline, records: baseline.records.toReversed() },
          {
            ...candidate,
            records: candidate.records.toReversed(),
            edges: candidate.edges.toReversed(),
          },
          owner,
        ),
      )
      assert.deepEqual(
        forward.changes.map((change) => {
          return change.kind === "changed"
            ? [
                change.before.key.name,
                change.citationChanged,
                change.descriptionChanged,
                change.contract,
                change.relationshipsChanged,
              ]
            : [change.record.key.name, change.kind, change.coverage]
        }),
        [
          ["install", true, false, "unchanged", false],
          ["retired", "removed", "unobserved"],
          ["Input", false, true, "unchanged", false],
          ["Redacted", false, false, "coverage-changed", false],
        ],
      )
      const reverse = yield* compareDeclarationSnapshots(candidate, baseline, owner)
      assert.strictEqual(reverse.before, "1.1.0")
      assert.strictEqual(reverse.after, "1.0.0")
      assert.deepInclude(reverse.changes[1], { kind: "added", coverage: "unobserved" })
      const reverseMove = reverse.changes[0]
      assert.strictEqual(
        reverseMove?.kind === "changed" && reverseMove.after.citation.route,
        "/old/",
      )

      const duplicate = yield* Effect.flip(
        compareDeclarationSnapshots(
          { ...baseline, records: [...baseline.records, guide] },
          candidate,
          owner,
        ),
      )
      assert.strictEqual(duplicate.code, "invalid-snapshot")
      assert.include(duplicate.message, "Duplicate declaration")
      for (const [invalid, code] of [
        [null, "invalid-snapshot"],
        [{ ...candidate, version: 2 }, "unsupported-version"],
        [
          {
            ...candidate,
            records: [],
            edges: [],
            packages: [{ name: "@other/library", release: { state: "known", value: "1.0.0" } }],
          },
          "missing-package",
        ],
        [
          {
            ...candidate,
            packages: [
              { name: owner, release: { state: "unknown", reason: "No release was declared." } },
            ],
          },
          "unknown-edition",
        ],
      ] as const) {
        const failure = yield* Effect.flip(compareDeclarationSnapshots(baseline, invalid, owner))
        assert.strictEqual(failure.side, "after")
        assert.strictEqual(failure.code, code)
      }
    })
  },
)

it("resolves archived aliases and gives a removed declaration an explicit parent", () => {
  const inventory = {
    version: 1,
    base: "/manual/v1/",
    pages: [
      {
        route: "/start/",
        identity: "guide:site:start",
        title: "Start",
        aliases: ["/earlier/"],
        anchors: [{ id: "install", label: "Install", kind: "heading", aliases: ["setup"] }],
      },
    ],
  } as const satisfies UrlInventory
  const resolved = editionPageAt(inventory, "/manual/v1/earlier/", "setup")
  assert.equal(resolved?.page.identity, "guide:site:start")
  assert.equal(resolved?.route, "/manual/v1/start/")
  assert.equal(resolved?.anchor?.id, "install")
  assert.isUndefined(editionPageAt(inventory, "/manual/v2/start/"))

  const key = {
    package: "@example/sdk",
    kind: "schema",
    name: "Settings",
    path: [{ kind: "field", key: "removed" }],
    side: "encoded",
  } as const
  const landing = { route: "/manual/v2/" }
  const parent = { route: "/manual/v2/reference/settings/" }
  const found = editionDeclarationTarget(
    key,
    ({ path }) => {
      return path.length === 0 ? parent : undefined
    },
    undefined,
    landing,
  )
  assert.deepEqual(found, { kind: "parent", citation: parent })
  assert.deepEqual(
    editionDeclarationTarget(
      key,
      () => {
        return undefined
      },
      undefined,
      landing,
    ),
    { kind: "unavailable", citation: landing },
  )
  const citation = { ...parent, fragment: "field-removed" }
  assert.deepEqual(
    editionDeclarationTarget(
      key,
      () => {
        return citation
      },
      parent,
      landing,
    ),
    { kind: "exact", citation },
  )
})
