import { assert, it } from "@effect/vitest"
import { buildDocumentIndex } from "@stato/core"
import { Array, Effect } from "effect"
import { createSearchIndex, searchDocuments } from "../src/index.js"

it.effect(
  "searches the published index across sources, ranks titles and preserves base and heading URLs",
  () => {
    return Effect.gen(function* () {
      const index = yield* buildDocumentIndex(
        Array.map(
          [
            {
              id: "markdown:guide",
              title: "Schema guide",
              route: "/guide/",
              text: "Introduction to pageSize",
              headings: [],
              draft: false,
            },
            {
              id: "schema:user",
              title: "User",
              route: "/user/",
              text: "Schema string fields",
              headings: [
                {
                  id: "fields",
                  text: "Schema fields",
                  level: 2,
                  declarations: [{ name: "pageSize", detail: "number · Required · 1–100" }],
                },
              ],
              draft: false,
            },
            {
              id: "http-api:api",
              title: "API",
              route: "/api/",
              text: "Payload schema",
              headings: [],
              draft: false,
            },
            {
              id: "typescript:source",
              title: "Source",
              route: "/source/",
              text: "Schema helper",
              headings: [],
              draft: false,
            },
            {
              id: "draft",
              title: "Schema secret",
              route: "/draft/",
              text: "Secret",
              headings: [],
              draft: true,
            },
          ],
          (entry) => {
            return {
              ...entry,
              source: entry.id,
              metadata: { title: entry.title, draft: entry.draft },
              links: [],
            }
          },
        ),
        { base: "/docs/" },
      )

      const entries = createSearchIndex(index, "/docs/")

      const results = searchDocuments(entries, "SCHEMA")

      assert.strictEqual(results.length, 4)
      assert.strictEqual(results[0]?.url, "/docs/guide/")
      assert.strictEqual(results[1]?.url, "/docs/user/#fields")
      assert.deepEqual(
        Array.map(searchDocuments(entries, "schema fields"), (entry) => {
          return entry.title
        }),
        ["User"],
      )
      const fieldMatches = searchDocuments(entries, "PAGESIZE")
      assert.deepEqual(
        Array.map(fieldMatches, ({ title, url, excerpt }) => {
          return { title, url, excerpt }
        }),
        [
          {
            title: "User › pageSize",
            url: "/docs/user/#fields",
            excerpt: "number · Required · 1–100",
          },
          { title: "Schema guide", url: "/docs/guide/", excerpt: "Introduction to pageSize" },
        ],
      )
      assert.deepEqual(searchDocuments(entries, "secret"), [])
      assert.deepEqual(searchDocuments(entries, "  "), [])
      assert.deepEqual(searchDocuments(entries, "unknown"), [])
      assert.strictEqual(searchDocuments(entries, "schema", 1).length, 1)
      assert.deepEqual(searchDocuments(entries, "schema", -1), [])
    })
  },
)

it("recovers a reader's intended section and keeps unrelated operations and literal numbers apart", () => {
  const entries = [
    {
      id: "catalog",
      title: "Catalog",
      url: "/manual/catalog/",
      description: "Library service",
      text: "GET POST 503",
      headings: [
        {
          title: "GET /books",
          url: "/manual/catalog/#books",
          declarations: [{ name: "catalog.listBooks", detail: "GET /books · List books" }],
        },
        {
          title: "POST /readers",
          url: "/manual/catalog/#register",
          declarations: [{ name: "card503", detail: "A literal identifier" }],
        },
      ],
    },
    {
      id: "guide",
      title: "Schema guide",
      url: "/manual/guide/",
      description: "",
      text: "operations",
      headings: [],
    },
  ]

  for (const query of ["GET listBokos", "listBoks", "listBoooks", "listBooxs"]) {
    const results = searchDocuments(entries, query)
    assert.lengthOf(results, 1)
    assert.strictEqual(results[0]?.url, "/manual/catalog/#books")
    assert.strictEqual(results[0]?.matchedTerm, "listBooks")
  }

  assert.strictEqual(searchDocuments(entries, "schmea guide")[0]?.matchedTerm, "Schema")
  assert.strictEqual(searchDocuments(entries, "listBooks")[0]?.matchedTerm, undefined)
  assert.strictEqual(searchDocuments(entries, "schem")[0]?.matchedTerm, undefined)
  assert.strictEqual(
    searchDocuments(
      [
        {
          ...entries[0],
          id: "literal",
          title: "listBokos",
          url: "/literal/",
          description: "",
          text: "",
          headings: [],
        },
        ...entries,
      ],
      "listBokos",
    ).length,
    1,
  )
  for (const query of ["POST listBokos", "504", "card504", "shcmae", "gte"]) {
    assert.isEmpty(searchDocuments(entries, query))
  }
})

it("ranks qualified names and call spellings while preserving exact declaration targets", () => {
  const entries = [
    {
      id: "prose",
      title: "Usage",
      url: "/usage/",
      description: "Run FlowmarkClient workflows",
      text: "Call setProperties() after a workflow.",
      headings: [],
    },
    {
      id: "method",
      title: "setProperties",
      url: "/methods/set-properties/",
      description: "Update an entry",
      text: "Keep properties current.",
      headings: [],
      symbols: ["FlowmarkClient.setProperties"],
    },
    {
      id: "other",
      title: "OtherClient.setProperties",
      url: "/other/",
      description: "",
      text: "setProperties",
      headings: [],
      symbols: ["OtherClient.setProperties"],
    },
    {
      id: "schema",
      title: "WorkflowFailure",
      url: "/workflow-failure/",
      description: "Failure reason",
      text: "retryable",
      headings: [
        {
          title: "Overview",
          url: "/workflow-failure/#overview",
          declarations: [{ id: "field-retryable", name: "retryable", detail: "Optional boolean" }],
        },
      ],
    },
  ]

  Array.forEach(
    ["setProperties", "setProperties()", "setProperties<T>()", "FlowmarkClient.setProperties()"],
    (query) => {
      assert.strictEqual(searchDocuments(entries, query)[0]?.url, "/methods/set-properties/")
    },
  )

  assert.strictEqual(searchDocuments(entries, "OtherClient.setProperties")[0]?.url, "/other/")
  assert.strictEqual(searchDocuments(entries, "WorkflowFailure")[0]?.url, "/workflow-failure/")
  assert.strictEqual(
    searchDocuments(entries, "retryable")[0]?.url,
    "/workflow-failure/#field-retryable",
  )
  assert.strictEqual(searchDocuments(entries, "after a workflow")[0]?.url, "/usage/")
})

it("returns independent operation excerpts and prefers literal qualified identifiers over close matches", () => {
  const api = {
    id: "wire",
    title: "Catalog API",
    url: "/manual/catalog/",
    description: "API overview",
    text: "Rotate credentials safely. Rotate credentials during an outage.",
    headings: [
      {
        title: "POST /credentials",
        url: "/manual/catalog/#post-credentials",
        text: "Rotate credentials safely.",
        declarations: [{ name: "Sdk.call3", detail: "Creates a rotation." }],
      },
      {
        title: "DELETE /credentials",
        url: "/manual/catalog/#delete-credentials",
        text: "Rotate credentials during an outage.",
      },
    ],
  }
  const prose = {
    id: "guide",
    title: "Calling the SDK",
    url: "/manual/guide/",
    description: "",
    text: "Invoke Sdk.call3 from a worker. Use rotation profile 32.",
    headings: [],
  }
  const results = searchDocuments([api, prose], "rotate credentials")
  assert.deepEqual(
    results.map(({ url, excerpt }) => {
      return [url, excerpt]
    }),
    [
      ["/manual/catalog/#delete-credentials", "Rotate credentials during an outage."],
      ["/manual/catalog/#post-credentials", "Rotate credentials safely."],
    ],
  )
  assert.equal(
    searchDocuments([api, prose], "Sdk.call3")[0]?.url,
    "/manual/catalog/#post-credentials",
  )
  assert.deepEqual(
    searchDocuments([api, prose], "Sdk.cal3").map(({ url, matchedTerm }) => {
      return [url, matchedTerm]
    }),
    [["/manual/catalog/#post-credentials", "Sdk.call3"]],
  )
  assert.isEmpty(searchDocuments([api, prose], "Sdk.cal4"))
  assert.isEmpty(searchDocuments([{ ...prose, text: "Invoke Sdk.call32." }], "Sdk.call3"))
  assert.isEmpty(searchDocuments([prose], "rotation profile 3"))
  const literal = { ...prose, title: "Sdk.cal3" }
  assert.deepEqual(
    searchDocuments([api, literal], "Sdk.cal3").map(({ url, matchedTerm }) => {
      return [url, matchedTerm]
    }),
    [["/manual/guide/", undefined]],
  )
})
