import { assert, it } from "@effect/vitest"
import { Array, Effect, Option, Result, Schema } from "effect"
import { vi } from "vitest"
import { schemaExplorer } from "../src/SchemaFormDefinition.js"
import { fieldKey, formInput } from "../src/SchemaFormModel.js"
import { schemaFormPlan } from "../src/SchemaFormPlan.js"

const Registration = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(2)),
  count: Schema.Number,
  parsed: Schema.NumberFromString,
  active: Schema.Boolean,
  role: Schema.Literals(["reader", "editor"]),
  profile: Schema.optionalKey(
    Schema.Struct({ city: Schema.String, age: Schema.optionalKey(Schema.Number) }),
  ),
  entries: Schema.Array(Schema.String),
  contact: Schema.Union([
    Schema.Struct({ email: Schema.String }),
    Schema.Struct({ phone: Schema.String }),
  ]),
})

it.effect(
  "derives encoded controls without invoking predicates/defaults and validates with the original Schema",
  () => {
    return Effect.gen(function* () {
      const predicate = vi.fn((value: string) => {
        return value !== "blocked"
      })
      const defaultValue = vi.fn(() => {
        return "Reader"
      })
      const schema = Schema.Struct({
        name: Schema.String.check(Schema.makeFilter(predicate)).annotate({
          description: "Display name",
        }),
        label: Schema.String.pipe(Schema.withDecodingDefaultKey(Effect.sync(defaultValue))),
      })
      const definition = schemaExplorer(schema)
      const fields = schemaFormPlan(schema)
      assert.strictEqual(fields[1]?.kind, "string")
      assert.strictEqual(fields[1]?.description, "Display name")
      assert.strictEqual(predicate.mock.calls.length, 0)
      assert.strictEqual(defaultValue.mock.calls.length, 0)
      yield* definition.validate({ name: "Allowed" })
      assert.strictEqual(predicate.mock.calls.length, 1)
      assert.strictEqual(defaultValue.mock.calls.length, 1)
      yield* definition.validate({ name: "blocked" }).pipe(Effect.flip)
      assert.strictEqual(predicate.mock.calls.length, 2)
    })
  },
)

it.effect(
  "assembles encoded inputs, omits optional objects and retains nested/union/array validation",
  () => {
    return Effect.gen(function* () {
      const fields = schemaFormPlan(Registration)
      const field = (path: ReadonlyArray<string>) => {
        return Option.getOrThrow(
          Array.findFirst(fields, (field) => {
            return fieldKey(field.path) === fieldKey(path)
          }),
        )
      }
      assert.strictEqual(field(["count"]).kind, "number")
      assert.strictEqual(field(["parsed"]).kind, "string")
      assert.strictEqual(field(["active"]).kind, "boolean")
      assert.deepEqual(field(["role"]).choices, ['"reader"', '"editor"'])
      assert.strictEqual(field(["entries"]).kind, "json")
      assert.include(field(["contact"]).limitation, "Union")
      const values = {
        [fieldKey(["name"])]: "Martin",
        [fieldKey(["count"])]: "12",
        [fieldKey(["parsed"])]: "42",
        [fieldKey(["active"])]: "true",
        [fieldKey(["role"])]: '"editor"',
        [fieldKey(["entries"])]: '["one"]',
        [fieldKey(["contact"])]: '{"email":"hello@example.com"}',
        [fieldKey(["profile", "city"])]: "Stockholm",
      }
      const encoded = Result.getOrThrow(formInput(fields, values, {}))
      const decoded = yield* schemaExplorer(Registration).validate(encoded)
      assert.deepEqual(decoded, {
        name: "Martin",
        count: 12,
        parsed: 42,
        active: true,
        role: "editor",
        entries: ["one"],
        contact: { email: "hello@example.com" },
      })
      const included = Result.getOrThrow(
        formInput(fields, values, { [fieldKey(["profile"])]: true }),
      )
      assert.include(JSON.stringify(included), "Stockholm")
      assert.notInclude(JSON.stringify(included), '"age"')
      yield* schemaExplorer(Registration).validate(included)
      const invalid = formInput(fields, { ...values, [fieldKey(["count"])]: "" }, {})
      assert.isTrue(Result.isFailure(invalid))
      const union = Result.getOrThrow(
        formInput(fields, { ...values, [fieldKey(["contact"])]: '{"other":true}' }, {}),
      )
      assert.include(
        (yield* schemaExplorer(Registration).validate(union).pipe(Effect.flip)).message,
        "contact",
      )
    })
  },
)

it("keeps recursive/opaque structures bounded and makes their JSON fallback explicit", () => {
  interface Tree {
    readonly name: string
    readonly children: ReadonlyArray<Tree>
  }
  const tree: Schema.Schema<Tree> = Schema.Struct({
    name: Schema.String,
    children: Schema.Array(
      Schema.suspend(() => {
        return tree
      }),
    ),
  })
  const fields = schemaFormPlan(tree)
  assert.isBelow(fields.length, 20)
  assert.include(fields[2]?.limitation ?? "", "JSON editor")
  assert.strictEqual(schemaFormPlan(Schema.Unknown)[0]?.kind, "json")
})
