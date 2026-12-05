import { assert, it } from "@effect/vitest"
import { Array, Effect, Layer, Option, Schema } from "effect"
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiMiddleware,
  HttpApiSchema,
  HttpApiSecurity,
  OpenApi,
} from "effect/http-api"
import { generateHttpApiReference } from "../src/http-api.js"

const Person = Schema.Struct({ name: Schema.String }).annotate({ identifier: "Person" })

const Missing = Schema.TaggedStruct("Missing", { message: Schema.String })
  .annotate({ identifier: "Missing" })
  .pipe(HttpApiSchema.status(404))

const Api = HttpApi.make("people")
  .add(
    HttpApiGroup.make("people").add(
      HttpApiEndpoint.get("get", "/people/:id", {
        params: { id: Schema.String },
        query: { expand: Schema.optionalKey(Schema.String) },
        headers: { "x-request-id": Schema.optionalKey(Schema.String) },
        success: Person,
        error: Missing,
      }),
      HttpApiEndpoint.post("create", "/people", {
        payload: Person,
        success: Person.pipe(HttpApiSchema.status(201)),
      }).annotateMerge(
        OpenApi.annotations({ summary: "Create person", description: "A contract description." }),
      ),
    ),
  )
  .annotateMerge(OpenApi.annotations({ title: "People", version: "2.0.0" }))

it.effect(
  "reads paths, query/headers, bodies, statuses and schema references using official OpenAPI",
  () => {
    return Effect.gen(function* () {
      const generated = yield* generateHttpApiReference(
        "references.ts",
        { name: "People", title: "People", route: "/api/", api: Api },
        [
          { name: "Person", title: "Person", route: "/person/", schema: Person },
          { name: "Missing", title: "Missing", route: "/missing/", schema: Missing },
        ],
      )

      const get = Option.getOrThrow(
        Array.findFirst(generated.content.operations, (operation) => {
          return operation.method === "GET"
        }),
      )

      assert.strictEqual(get.path, "/people/{id}")
      assert.sameDeepMembers(
        Array.map(get.parameters, (p) => {
          return [p.location, p.name, p.required]
        }),
        [
          ["path", "id", true],
          ["query", "expand", false],
          ["header", "x-request-id", false],
        ],
      )
      assert.deepEqual(
        Array.map(get.responses, (r) => {
          return r.status
        }),
        ["200", "404"],
      )
      assert.isTrue(
        Array.some(get.links, (link) => {
          return link.target === "/person/"
        }),
      )
      assert.isTrue(
        Array.some(get.links, (link) => {
          return link.target === "/missing/"
        }),
      )

      const post = Option.getOrThrow(
        Array.findFirst(generated.content.operations, (operation) => {
          return operation.method === "POST"
        }),
      )

      assert.strictEqual(post.summary, "Create person")
      assert.strictEqual(post.request[0]?.contentType, "application/json")
      assert.strictEqual(post.responses[0]?.status, "201")
      assert.strictEqual(generated.resource.fileName, "api/openapi.json")
      assert.deepEqual(JSON.parse(generated.resource.content), OpenApi.fromApi(Api))
      assert.strictEqual(
        generated.document.headings.length,
        generated.content.operations.length + generated.content.schemas.length,
      )
    })
  },
)

it.effect("rejects malformed APIs and ambiguous selected Schema identities", () => {
  return Effect.gen(function* () {
    const malformed = yield* Effect.flip(
      generateHttpApiReference("bad.ts", { name: "Bad", title: "Bad", route: "/bad/", api: {} }),
    )

    assert.include(malformed.message, "bad.ts")

    const ambiguous = yield* Effect.flip(
      generateHttpApiReference(
        "definitions.ts",
        { name: "People", title: "People", route: "/api/", api: Api },
        [
          { name: "A", title: "A", route: "/a/", schema: Person },
          { name: "B", title: "B", route: "/b/", schema: Person },
        ],
      ),
    )

    assert.include(ambiguous.message, "selected more than once")
    assert.include(ambiguous.message, "definitions.ts#People")
  })
})

it.effect("does not run default Effects, decoders or declared production Layers", () => {
  return Effect.gen(function* () {
    const production = Layer.effectDiscard(Effect.die("Production must not start"))

    assert.isDefined(production)

    const guarded = Schema.Struct({
      value: Schema.String.pipe(Schema.withDecodingDefault(Effect.die("Default must not run"))),
    })

    const api = HttpApi.make("guarded").add(
      HttpApiGroup.make("group").add(
        HttpApiEndpoint.post("post", "/guarded", { payload: guarded, success: Schema.Void }),
      ),
    )

    const result = yield* generateHttpApiReference("guarded.ts", {
      name: "Guarded",
      title: "Guarded",
      route: "/guarded/",
      api,
    })

    assert.strictEqual(result.content.operations.length, 1)
    assert.isTrue(result.content.operations[0]?.requestRequired)
  })
})

class Authorization extends HttpApiMiddleware.Service<Authorization>()("test/Authorization", {
  security: { bearer: HttpApiSecurity.bearer },
}) {}

it.effect("reads declared security metadata without a middleware implementation", () => {
  return Effect.gen(function* () {
    const api = HttpApi.make("secured").add(
      HttpApiGroup.make("secured")
        .add(HttpApiEndpoint.get("get", "/private", { success: Schema.String }))
        .middleware(Authorization),
    )

    const result = yield* generateHttpApiReference("secured.ts", {
      name: "Secured",
      title: "Secured",
      route: "/secured/",
      api,
    })

    assert.include(result.content.securitySchemes, "bearer")
    assert.include(result.content.operations[0]?.security ?? "", "bearer")
  })
})

class ClassError extends Schema.TaggedError<ClassError>()("ClassError", {
  message: Schema.String,
}) {}

it.effect("links class error wire identities through official JSON Schema conversion", () => {
  return Effect.gen(function* () {
    const error = ClassError.annotate({ identifier: "ClassError" }).pipe(HttpApiSchema.status(404))

    const api = HttpApi.make("errors").add(
      HttpApiGroup.make("errors").add(
        HttpApiEndpoint.get("get", "/item", { success: Schema.String, error }),
      ),
    )

    const result = yield* generateHttpApiReference(
      "errors.ts",
      { name: "Errors", title: "Errors", route: "/errors/", api },
      [{ name: "ClassError", title: "ClassError", route: "/class-error/", schema: error }],
    )

    assert.isTrue(
      Array.some(result.content.operations[0]?.links ?? [], (link) => {
        return link.target === "/class-error/"
      }),
    )
    assert.isTrue(
      Array.some(result.document.links, (link) => {
        return link.target === "/class-error/"
      }),
    )
  })
})

it.effect("inherits path parameters and honors operation overrides by name and location", () => {
  return Effect.gen(function* () {
    const contract = Api.annotateMerge(
      OpenApi.annotations({
        transform: (spec) => {
          const path = "/people/{id}"
          return {
            ...spec,
            paths: {
              ...spec.paths,
              [path]: {
                ...spec.paths[path],
                parameters: [
                  {
                    in: "header",
                    name: "edition-header",
                    required: true,
                    schema: { type: "string" },
                  },
                  {
                    in: "header",
                    name: "x-request-id",
                    required: true,
                    schema: { type: "string" },
                  },
                  { in: "query", name: "x-request-id", required: true, schema: { type: "string" } },
                ],
              },
            },
          }
        },
      }),
    )
    const result = yield* generateHttpApiReference("api.ts", {
      name: "People",
      title: "People",
      route: "/people/",
      api: contract,
    })
    const parameters =
      result.content.operations.find((op) => {
        return op.method === "GET"
      })?.parameters ?? []
    assert.deepEqual(
      parameters
        .filter((p) => {
          return p.name === "x-request-id"
        })
        .map((p) => {
          return [p.location, p.required]
        }),
      [
        ["query", true],
        ["header", false],
      ],
    )
    assert.isTrue(
      parameters.some((p) => {
        return p.location === "header" && p.name === "edition-header" && p.required
      }),
    )
    assert.deepEqual(JSON.parse(result.resource.content), OpenApi.fromApi(contract))
  })
})
