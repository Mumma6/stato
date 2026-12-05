import { assert, it } from "@effect/vitest"
import { Array, Effect, Layer, Option, Schema } from "effect"
import { OpenRpc, Rpc, RpcGroup, RpcMiddleware } from "effect/rpc"
import { generateRpcReference } from "../src/rpc.js"

const User = Schema.Struct({
  id: Schema.String,
  name: Schema.String.check(
    Schema.makeFilter(() => {
      throw new Error("Never invoke decoder checks")
    }),
  ),
}).annotate({
  identifier: "User",
})
const Missing = Schema.Struct({ _tag: Schema.Literal("Missing"), message: Schema.String }).annotate(
  { identifier: "Missing" },
)
const Denied = Schema.Struct({ _tag: Schema.Literal("Denied") }).annotate({ identifier: "Denied" })

class Authentication extends RpcMiddleware.Service<Authentication>()("test/Authentication", {
  error: Denied,
}) {}

const Users = RpcGroup.make(
  Rpc.make("Find", {
    payload: { id: Schema.String, expand: Schema.optionalKey(Schema.Boolean) },
    success: User,
    error: Missing,
  }).annotateMerge(
    OpenRpc.annotations({
      summary: "Find a user",
      description: "Contract description",
      deprecated: true,
    }),
  ),
  Rpc.make("Events", { success: User, error: Missing, stream: true }),
  Rpc.make("Position", { payload: Schema.Tuple([Schema.Int]), success: Schema.Void }),
)
  .middleware(Authentication)
  .annotate(OpenRpc.Description, "Group-level description")

it.effect(
  "reuses OpenRPC for unary, positional and streaming contracts without invoking application code",
  () => {
    return Effect.gen(function* () {
      // These are intentionally unusable; generation must not acquire or run them.
      const production = Layer.effectDiscard(Effect.die("Never build production"))
      const handlers = Users.toLayer(Effect.die("Never acquire handlers"))
      assert.isDefined(production)
      assert.isDefined(handlers)

      const generated = yield* generateRpcReference(
        "references.ts",
        {
          name: "Users",
          title: "Users RPC",
          route: "/rpc/",
          group: Users,
          version: "1.0.0",
        },
        [
          { name: "User", title: "User", route: "/user/", schema: User },
          { name: "Missing", title: "Missing", route: "/missing/", schema: Missing },
        ],
      )
      const official = OpenRpc.fromRpcGroup(Users, {
        info: { title: "Users RPC", version: "1.0.0" },
      })
      assert.deepEqual(JSON.parse(generated.resource.content), official)
      assert.strictEqual(generated.document.reference, "rpc:Users")

      const find = Option.getOrThrow(
        Array.findFirst(generated.content.methods, (method) => {
          return method.name === "Find"
        }),
      )
      assert.strictEqual(find.summary, "Find a user")
      assert.isTrue(find.deprecated)
      assert.isTrue(
        Array.some(find.links, (link) => {
          return link.target === "@ref/schema:User"
        }),
      )
      assert.isTrue(
        Array.some(find.links, (link) => {
          return link.target === "@ref/schema:Missing"
        }),
      )
      const error = Option.getOrThrow(Array.last(find.contracts))
      assert.include(JSON.stringify(error.reading), "Denied")
      assert.include(JSON.stringify(error.reading), "Missing")
      assert.include(generated.document.text, "Contract description")
      assert.include(generated.document.text, "x-effect-stream")

      const stream = Option.getOrThrow(
        Array.findFirst(generated.content.methods, (method) => {
          return method.name === "Events"
        }),
      )
      assert.strictEqual(stream.contracts[1]?.label, "Success stream item")
      assert.include(JSON.stringify(stream.contracts[1]?.reading), "name")
    })
  },
)

it.effect(
  "retains diagnostics for invalid groups, unsupported wire payloads and ambiguous schemas",
  () => {
    return Effect.gen(function* () {
      const selection = {
        name: "Users",
        title: "Users",
        route: "/rpc/",
        version: "1",
        group: Users,
      }
      const invalid = yield* generateRpcReference("bad.ts", { ...selection, group: {} }).pipe(
        Effect.flip,
      )
      assert.include(invalid.message, "bad.ts")
      assert.include(invalid.detail, "group")
      const scalar = yield* generateRpcReference("scalar.ts", {
        ...selection,
        group: RpcGroup.make(Rpc.make("Scalar", { payload: Schema.String })),
      }).pipe(Effect.flip)
      assert.include(scalar.detail, "Scalar")
      const ambiguous = yield* generateRpcReference("duplicate.ts", selection, [
        { name: "One", title: "One", route: "/one/", schema: User },
        { name: "Two", title: "Two", route: "/two/", schema: User },
      ]).pipe(Effect.flip)
      assert.include(ambiguous.detail, "selected more than once")
    })
  },
)
