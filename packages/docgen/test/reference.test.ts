import { assert, it } from "@effect/vitest"
import { buildDocumentIndex } from "@stato/core"
import { Array, Effect, Layer, Schema } from "effect"
import { vi } from "vitest"
import { generateSchemaReference } from "../src/index.js"

it.effect(
  "projects optional and nested fields, literals, unions, descriptions and declared checks",
  () => {
    return Effect.gen(function* () {
      const schema = Schema.Struct({
        name: Schema.String.check(Schema.isMinLength(2)).annotate({ description: "Display name" }),
        status: Schema.Literals(["active", "paused"]),
        count: Schema.optionalKey(Schema.NumberFromString),
        address: Schema.Struct({ city: Schema.String }),
      })

      const result = yield* generateSchemaReference("definitions.ts", {
        name: "Person",
        title: "Person",
        route: "/reference/person/",
        schema,
      })

      const fields = result.reference.sections[0]?.fields

      assert.include(result.document.text, "Display name")
      assert.include(result.document.text, "at least 2")
      assert.deepEqual(
        Array.map(fields ?? [], (field) => {
          return [field.name, field.required]
        }),
        [
          ["name", true],
          ["status", true],
          ["count", false],
          ["address", true],
          ["address.city", true],
        ],
      )
      assert.include(result.document.text, '"active" | "paused"')
      assert.strictEqual(fields?.[2]?.type, "string")

      const decoded = yield* generateSchemaReference("definitions.ts", {
        name: "Person",
        title: "Person",
        route: "/reference/person/",
        schema,
        side: "type",
      })

      assert.strictEqual(decoded.reference.sections[0]?.fields[2]?.type, "number")
      assert.strictEqual(decoded.reference.side, "type")
    })
  },
)

interface Tree {
  readonly name: string
  readonly children: ReadonlyArray<Tree>
}

const Tree: Schema.Schema<Tree> = Schema.Struct({
  name: Schema.String,
  children: Schema.Array(
    Schema.suspend(() => {
      return Tree
    }),
  ),
}).annotate({ identifier: "Overview" })

it.effect(
  "allocates recursive named references without confusing a name with the overview heading",
  () => {
    return Effect.gen(function* () {
      const result = yield* generateSchemaReference("tree.ts", {
        name: "Tree",
        title: "Tree",
        route: "/tree/",
        schema: Tree,
      })

      assert.deepEqual(
        Array.map(result.document.headings, (h) => {
          return h.id
        }),
        ["overview", "overview-2"],
      )
      assert.deepEqual(result.document.links, [{ image: false, target: "#overview-2" }])

      const index = yield* buildDocumentIndex([result.document], { base: "/docs/" })

      assert.strictEqual(index.documents[0]?.links[0]?.href, "/docs/tree/#overview-2")
      assert.include(result.document.text, "children")
    })
  },
)

it.effect(
  "labels opaque declarations and checks without invoking validation or building declared Layers",
  () => {
    return Effect.gen(function* () {
      const guard = vi.fn((input: unknown): input is Date => {
        return input instanceof Date
      })

      const check = vi.fn(() => {
        return true
      })

      const production = Layer.effectDiscard(Effect.die("Production must never start"))

      assert.isDefined(production)

      const schema = Schema.Struct({
        opaque: Schema.declare((input: unknown): input is Date => {
          return guard(input)
        }),
        custom: Schema.String.check(Schema.makeFilter(check)),
        defaulted: Schema.String.pipe(
          Schema.withDecodingDefault(Effect.die("Default factory must not run")),
        ),
      })

      const result = yield* generateSchemaReference("opaque.ts", {
        name: "Opaque",
        title: "Opaque",
        route: "/opaque/",
        schema,
      })

      assert.include(Array.join(result.reference.limitations, " "), "Opaque declarations")
      assert.include(Array.join(result.reference.limitations, " "), "Opaque checks")
      assert.strictEqual(guard.mock.calls.length, 0)
      assert.strictEqual(check.mock.calls.length, 0)

      const invalid = yield* Effect.flip(
        generateSchemaReference("invalid.ts", {
          name: "Invalid",
          title: "Invalid",
          route: "/invalid/",
          schema: {},
        }),
      )

      assert.include(invalid.message, "invalid.ts")
      assert.include(invalid.message, "schema")
    })
  },
)

it.effect(
  "qualifies collection, tuple and union member checks in the reading and search projections",
  () => {
    return Effect.gen(function* () {
      const checked = Schema.String.check(Schema.isMinLength(7))
      const { reference, document } = yield* generateSchemaReference("catalog.ts", {
        name: "Catalog",
        title: "Catalog",
        route: "/catalog/",
        schema: Schema.Struct({
          tags: Schema.Array(checked),
          pair: Schema.Tuple([Schema.Number, checked]),
          choice: Schema.Union([Schema.Struct({ label: checked }), Schema.Number]),
        }),
      })
      const rules = reference.sections[0]?.fields.map((field) => {
        return field.constraints.join(" ")
      })
      assert.match(rules?.[0] ?? "", /each item: .*at least 7/)
      assert.match(rules?.[1] ?? "", /\[1\]: .*at least 7/)
      assert.match(rules?.[2] ?? "", /alternative 1 → label: .*at least 7/)
      assert.include(document.text, rules?.[0] ?? "missing rule")
    })
  },
)

it.effect("uses stable addresses for nested and repeated union fields", () => {
  return Effect.gen(function* () {
    const shared = Schema.Struct({ value: Schema.String })
    const schema = Schema.Struct({
      "nested.value": Schema.Number,
      nested: shared,
      alternative: Schema.Union([shared, Schema.Struct({ value: Schema.Boolean })]),
    }).annotate({ description: "Nested values with alternatives." })
    const generated = yield* generateSchemaReference("selections.ts", {
      name: "FieldExample",
      schema,
    })
    const changed = yield* generateSchemaReference("selections.ts", {
      name: "FieldExample",
      schema: Schema.Struct({ unrelated: Schema.String, ...schema.fields }),
    })
    const fieldIds = (result: typeof generated) => {
      return Array.flatMap(result.document.headings, (heading) => {
        return Array.map(heading.declarations ?? [], (declaration) => {
          return declaration.id
        })
      })
    }

    assert.strictEqual(generated.document.route, "/reference/field-example/")
    assert.strictEqual(generated.document.metadata.description, "Nested values with alternatives.")
    assert.deepEqual(fieldIds(generated), [
      "field-nested~2e~value",
      "field-nested",
      "field-nested.value",
      "field-alternative",
      "field-alternative.variant-1.value",
      "field-alternative.variant-2.value",
    ])
    assert.deepEqual(fieldIds(changed).slice(1), fieldIds(generated))
    const named = yield* generateSchemaReference("selections.ts", {
      name: "FieldExample",
      schema: schema.annotate({ identifier: "PackageContract" }),
    })
    assert.deepEqual(fieldIds(named), fieldIds(generated))
    assert.strictEqual(named.document.metadata.description, generated.document.metadata.description)
  })
})
