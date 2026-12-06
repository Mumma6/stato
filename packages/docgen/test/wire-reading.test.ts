import { createHash } from "node:crypto"
import { assert, expect, it } from "@effect/vitest"
import { DeclarationCatalog } from "@stato/core/declaration-catalog"
import { Effect, HashMap, Schema, SchemaGetter } from "effect"
import { media } from "../src/HttpApiWire.js"
import { wireReading } from "../src/HttpApiWireReading.js"
import { compareHttpWire } from "../src/http-api.js"
import { generateSchemaReference } from "../src/SchemaReference.js"

const anchors = HashMap.make(["Book", "book-schema"])

it("preserves wire constraints and links to the allocated anchor for a model", () => {
  const reading = wireReading(
    {
      type: "object",
      required: ["name"],
      additionalProperties: false,
      properties: {
        name: { type: "string", minLength: 0, maxLength: 15, description: "Printed name" },
        books: { type: "array", items: { $ref: "#/components/schemas/Book" } },
        format: { type: "string", enum: ["print", "digital"] },
      },
    },
    anchors,
  )
  assert.deepEqual(reading, {
    label: "Object · additional fields forbidden",
    fields: [
      {
        name: "name",
        required: true,
        description: "Printed name",
        type: { label: "string · at least 0 Unicode code points · at most 15 Unicode code points" },
      },
      {
        name: "books",
        required: false,
        description: "",
        type: { label: "Array of Book", target: "#book-schema" },
      },
      { name: "format", required: false, description: "", type: { label: '"print" | "digital"' } },
    ],
  })
})

it("keeps the original wire object visible when a summary would discard behavior", () => {
  const reference = { $ref: "#/components/schemas/Book" }
  const schemas = [
    { ...reference, maxProperties: 2 },
    { anyOf: [reference, { type: "null" }] },
    { type: "array", items: reference, minItems: 1 },
    { type: "object", properties: {}, required: ["unlisted"] },
    { type: "object", properties: { name: { type: "string", pattern: "^A" } } },
    { type: "object", properties: {}, additionalProperties: reference },
  ]
  for (const schema of schemas) {
    assert.isUndefined(wireReading(schema, anchors))
    const [entry] = media({ "application/json": { schema } }, anchors)
    assert.isUndefined(entry?.reading)
    assert.deepEqual(JSON.parse(entry?.schema ?? "null"), { schema })
  }
  const annotated = { schema: reference, example: { title: "A book" } }
  const [entry] = media({ "application/json": annotated }, anchors)
  assert.isUndefined(entry?.reading)
  assert.deepEqual(JSON.parse(entry?.schema ?? "null"), annotated)
})

const owner = "@example/catalog"
const constructSnapshot = (
  request: Schema.JsonObject,
  response: Schema.JsonObject,
  options: {
    readonly route?: string
    readonly opaque?: boolean
    readonly dialect?: string
    readonly origin?: "generated" | "transform"
  } = {},
) => {
  const route = options.route ?? "/api/"
  const file = `${route}openapi.json`
  const media = (name: string) => {
    return { schema: { $ref: `#/components/schemas/${name}` } }
  }
  const input = media("Input")
  const output = media("Output")
  const operationPath = "/paths/~1users/post"
  const payloadPointer = `${operationPath}/requestBody/content/application~1json`
  const responsePointer = `${operationPath}/responses/200/content/application~1json`
  const bytes = JSON.stringify({
    openapi: options.dialect ?? "3.1.0",
    paths: {
      "/users": {
        post: {
          operationId: "users.post",
          requestBody: { required: true, content: { "application/json": input } },
          responses: {
            "200": { description: "Published", content: { "application/json": output } },
          },
        },
      },
    },
    components: { schemas: { Input: request, Output: response } },
  })
  const sha256 = createHash("sha256").update(bytes).digest("hex")
  const evidence = (pointer: string) => {
    return [
      {
        kind: "declared",
        basis: "openapi",
        origin: options.origin ?? "generated",
        location: { kind: "artifact", path: file, pointer, sha256 },
      },
    ]
  }
  const operation = {
    package: owner,
    kind: "http-api",
    name: "Users",
    path: [{ kind: "operation", key: "users.post" }],
    side: "encoded",
  }
  const payload = { package: owner, kind: "schema", name: "Input", path: [], side: "encoded" }
  const catalog = Schema.decodeUnknownSync(DeclarationCatalog)({
    format: "stato-declarations",
    version: 1,
    packages: [{ name: owner, release: { state: "known", value: "1.0.0" } }],
    records: [
      {
        key: operation,
        citation: { route, fragment: "post-users" },
        evidence: evidence(operationPath),
        facts: [
          {
            kind: "http-operation",
            method: "POST",
            path: "/users",
            operationId: "users.post",
            parameters: [],
          },
        ],
      },
      {
        key: payload,
        citation: { route: "/input/" },
        evidence: [{ kind: "declared", basis: "effect-schema" }],
        facts: options.opaque ? [{ kind: "schema-behavior", state: "unobserved" }] : [],
      },
    ],
    edges: [
      {
        from: operation,
        role: "http-request",
        direction: "input",
        slot: ["body", "application/json"],
        to: { kind: "selected", key: payload },
        required: true,
        evidence: evidence(payloadPointer),
        wire: JSON.stringify(input),
      },
      {
        from: operation,
        role: "http-response",
        direction: "output",
        slot: ["200", "application/json"],
        to: { kind: "inline" },
        evidence: evidence(responsePointer),
        wire: JSON.stringify(output),
      },
    ],
  })

  return { catalog, artifacts: new Map([[file, bytes]]) }
}

const nameObject = (minLength: number, description = "A name") => {
  return {
    type: "object",
    required: ["name"],
    additionalProperties: false,
    properties: { name: { type: "string", minLength, description } },
  }
}

it("classifies a narrower request and wider response, preserves evidence and reverses direction", () => {
  const before = constructSnapshot(nameObject(3), nameObject(4))
  const after = constructSnapshot(nameObject(4), nameObject(3), { route: "/moved/" })
  expect(compareHttpWire(before, after, owner)).toEqual([
    expect.objectContaining({
      rule: "minLength",
      role: "http-request",
      effect: "narrower",
      verdict: "potentially-breaking",
      before: { path: "/api/openapi.json", pointer: "/components/schemas/Input/properties/name" },
      after: { path: "/moved/openapi.json", pointer: "/components/schemas/Input/properties/name" },
    }),
    expect.objectContaining({
      rule: "minLength",
      role: "http-response",
      effect: "wider",
      verdict: "potentially-breaking",
      after: { path: "/moved/openapi.json", pointer: "/components/schemas/Output/properties/name" },
    }),
  ])
  expect(
    compareHttpWire(after, before, owner).map(({ verdict }) => {
      return verdict
    }),
  ).toEqual(["compatible-change", "compatible-change"])

  const docs = constructSnapshot(nameObject(3, "Changed prose"), nameObject(4), {
    route: "/moved/",
  })
  assert.deepEqual(compareHttpWire(before, docs, owner), [])
})

it("compares supported requiredness and primitive type rules", () => {
  const optional = { ...nameObject(3), required: [] }
  const before = constructSnapshot(optional, { type: "integer" })
  const after = constructSnapshot(nameObject(3), { type: "number" })

  expect(compareHttpWire(before, after, owner)).toEqual([
    expect.objectContaining({
      rule: "property-requiredness",
      effect: "narrower",
      verdict: "potentially-breaking",
    }),
    expect.objectContaining({
      rule: "primitive-type",
      effect: "wider",
      verdict: "potentially-breaking",
    }),
  ])
})

it.effect("marks recursion, callbacks and unmatched artifacts explicitly unclassified", () => {
  return Effect.gen(function* () {
    const { catalog } = yield* generateSchemaReference("contracts.ts", {
      name: "Input",
      schema: Schema.Struct({
        name: Schema.String.pipe(
          Schema.decodeTo(Schema.String, {
            decode: SchemaGetter.transform((value: string) => {
              return value.trim()
            }),
            encode: SchemaGetter.transform((value: string) => {
              return value
            }),
          }),
        ),
      }),
    })
    assert.isTrue(catalog.opaqueBehavior)
    const before = constructSnapshot(nameObject(3), nameObject(4))
    const transform = constructSnapshot(nameObject(3), nameObject(4), {
      opaque: catalog.opaqueBehavior,
    })
    expect(compareHttpWire(before, transform, owner)).toEqual([
      expect.objectContaining({
        role: "http-request",
        verdict: "unclassified",
        reason: expect.stringContaining("same wire shape"),
      }),
    ])
    const recursive = constructSnapshot(
      {
        ...nameObject(3),
        properties: { child: { $ref: "#/components/schemas/Input" } },
        required: [],
      },
      nameObject(4),
    )
    expect(compareHttpWire(recursive, recursive, owner)).toEqual([
      expect.objectContaining({
        role: "http-request",
        verdict: "unclassified",
        reason: expect.stringContaining("Recursive"),
      }),
    ])
    const callback = constructSnapshot(nameObject(3), nameObject(4), { origin: "transform" })
    expect(compareHttpWire(before, callback, owner)).toEqual([
      expect.objectContaining({
        verdict: "unclassified",
        reason: expect.stringContaining("callback"),
      }),
      expect.objectContaining({
        verdict: "unclassified",
        reason: expect.stringContaining("callback"),
      }),
    ])
    const oldDialect = constructSnapshot(nameObject(3), nameObject(4), { dialect: "3.0.3" })
    expect(compareHttpWire(before, oldDialect, owner)).toEqual([
      expect.objectContaining({
        verdict: "unclassified",
        reason: expect.stringContaining("3.1.0"),
      }),
      expect.objectContaining({
        verdict: "unclassified",
        reason: expect.stringContaining("3.1.0"),
      }),
    ])
    const substituted = {
      ...transform,
      artifacts: constructSnapshot(nameObject(8), nameObject(4)).artifacts,
    }
    expect(compareHttpWire(before, substituted, owner)).toEqual([
      expect.objectContaining({
        verdict: "unclassified",
        reason: expect.stringContaining("digest"),
      }),
      expect.objectContaining({
        verdict: "unclassified",
        reason: expect.stringContaining("digest"),
      }),
    ])
  })
})
