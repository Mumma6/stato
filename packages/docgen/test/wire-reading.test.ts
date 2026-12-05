import { assert, it } from "@effect/vitest"
import { HashMap } from "effect"
import { media } from "../src/HttpApiWire.js"
import { wireReading } from "../src/HttpApiWireReading.js"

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
