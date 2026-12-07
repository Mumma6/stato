import { Array, Effect, Option, Record, Schema } from "effect"
import { HttpApiReferenceError } from "./HttpApiDefinition.js"
import { httpApiOperations } from "./HttpApiOperations.js"
import { readHttpApi } from "./HttpApiReading.js"
import { bundleOpenApi } from "./OpenApiBundle.js"
import type { OpenApiDefinition } from "./OpenApiDefinition.js"

const nonEmpty = Schema.String.check(Schema.isNonEmpty())
const media = Schema.Record(Schema.String, Schema.JsonObject)
const security = Schema.Array(Schema.JsonObject)

const parameter = Schema.Struct({
  name: nonEmpty,
  in: Schema.Literals(["query", "header", "path", "cookie"]),
  schema: Schema.Json,
  required: Schema.optionalKey(Schema.Boolean),
  description: Schema.optionalKey(Schema.String),
})
const operation = Schema.Struct({
  operationId: Schema.String.check(Schema.isPattern(/^\S(?:[^\p{Cc}]*\S)?$/u)),
  parameters: Schema.optionalKey(Schema.Array(parameter)),
  responses: Schema.Record(
    Schema.String,
    Schema.Struct({
      description: Schema.String,
      content: Schema.optionalKey(media),
      headers: Schema.optionalKey(Schema.JsonObject),
    }),
  ),
  tags: Schema.optionalKey(Schema.Array(Schema.String)),
  security: Schema.optionalKey(security),
  requestBody: Schema.optionalKey(
    Schema.Struct({
      content: media,
      required: Schema.optionalKey(Schema.Boolean),
    }),
  ),
  description: Schema.optionalKey(Schema.String),
  summary: Schema.optionalKey(Schema.String),
  deprecated: Schema.optionalKey(Schema.Boolean),
})

const pathItem = Schema.Struct({
  get: Schema.optionalKey(operation),
  put: Schema.optionalKey(operation),
  post: Schema.optionalKey(operation),
  delete: Schema.optionalKey(operation),
  options: Schema.optionalKey(operation),
  head: Schema.optionalKey(operation),
  patch: Schema.optionalKey(operation),
  trace: Schema.optionalKey(operation),
  parameters: Schema.optionalKey(Schema.Array(parameter)),
})

const imported = Schema.Struct({
  openapi: Schema.Literal("3.1.0"),
  info: Schema.Struct({
    title: nonEmpty,
    version: nonEmpty,
    description: Schema.optionalKey(Schema.String),
  }),
  paths: Schema.Record(Schema.String.check(Schema.isPattern(/^\//u)), pathItem),
  components: Schema.optionalKey(
    Schema.Struct({
      schemas: Schema.optionalKey(Schema.JsonObject),
      securitySchemes: Schema.optionalKey(Schema.JsonObject),
    }),
  ),
  security: Schema.optionalKey(security),
})

const inline = new Set(["example", "examples", "default", "enum", "const"])
const dict = new Set([
  "properties",
  "patternProperties",
  "dependentSchemas",
  "schemas",
  "paths",
  "$defs",
  "responses",
  "content",
  "headers",
])
const isObject = (value: Schema.Json | undefined): value is Schema.JsonObject => {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

const encodePointer = (key: string) => {
  return key.replaceAll("~", "~0").replaceAll("/", "~1")
}

const firstUnsupported = (
  root: Schema.JsonObject,
  value: Schema.Json,
  pointer = "",
  depth = 0,
  names = false,
): Option.Option<string> => {
  if (depth > 128) {
    return Option.some(`The OpenAPI document exceeds the supported nesting at ${pointer}.`)
  }
  if (isObject(value)) {
    const target = value.$ref
    if (!names && typeof target === "string") {
      const match = /^#\/components\/schemas\/((?:[^~/]|~[01])+)$/u.exec(target)
      if (!match) {
        return Option.some(
          `Unsupported OpenAPI reference at ${pointer}/$ref: ${target}. Use a self-contained component Schema reference.`,
        )
      }

      const components = root.components
      const schemas = isObject(components) ? components.schemas : undefined
      const key = match[1]?.replaceAll("~1", "/").replaceAll("~0", "~") ?? ""
      if (!isObject(schemas) || !Object.hasOwn(schemas, key)) {
        return Option.some(`Unresolved OpenAPI component at ${pointer}/$ref: ${target}.`)
      }
    }

    return Array.findFirst(Record.toEntries(value), ([key, child]) => {
      const next = `${pointer}/${encodePointer(key)}`
      if (
        !names &&
        (key === "$id" ||
          key === "$dynamicRef" ||
          key === "$recursiveRef" ||
          key === "x-oai-additionalOperations")
      ) {
        return Option.some(`Unsupported OpenAPI keyword at ${next}.`)
      }

      return !names && inline.has(key)
        ? Option.none()
        : firstUnsupported(root, child, next, depth + 1, !names && dict.has(key))
    })
  }
  if (Schema.is(Schema.Array(Schema.Json))(value)) {
    return Array.findFirst(value, (child, index) => {
      return firstUnsupported(root, child, `${pointer}/${index}`, depth + 1)
    })
  }

  return Option.none()
}

export const generateExternalOpenApi = Effect.fn("stato.generateExternalOpenApi")(function* (
  definition: OpenApiDefinition,
  original: string,
  includeCatalog = false,
  files: Readonly<Record<string, string>> = {},
) {
  const fail = (cause: unknown) => {
    return cause instanceof HttpApiReferenceError
      ? cause
      : new HttpApiReferenceError({
          source: definition.source,
          cause,
        })
  }
  const artifact =
    Object.keys(files).length === 0
      ? original
      : yield* Effect.try({
          try: () => {
            return bundleOpenApi(definition.source, original, files)
          },
          catch: fail,
        })
  const input = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.JsonObject))(
    artifact,
  ).pipe(Effect.mapError(fail))
  if (input.openapi !== "3.1.0") {
    return yield* fail("Unsupported OpenAPI dialect. Use an OpenAPI 3.1.0 JSON document.")
  }
  const unsupported = firstUnsupported(input, input)
  if (Option.isSome(unsupported)) {
    return yield* fail(unsupported.value)
  }
  const spec = yield* Schema.decodeUnknownEffect(imported)(input).pipe(Effect.mapError(fail))

  return yield* Effect.try({
    try: () => {
      const operations = httpApiOperations(spec, definition.source)
      const duplicates = Array.findFirst(
        Object.entries(
          Array.groupBy(operations, ({ operation }) => {
            return operation.operationId
          }),
        ),
        ([, entries]) => {
          return entries.length > 1
        },
      )
      if (Option.isSome(duplicates)) {
        const [id, entries] = duplicates.value
        throw fail(
          `Duplicate OpenAPI operationId ${id} at ${Array.map(entries, ({ method, path }) => {
            return `${method} ${path}`
          }).join(" and ")}.`,
        )
      }
      if (operations.length === 0) {
        throw fail("Select an OpenAPI document with at least one identified HTTP operation.")
      }

      return readHttpApi(
        spec,
        definition,
        `${definition.source}#${definition.name}`,
        [],
        includeCatalog,
        "imported",
        {
          artifact,
          imported: true,
          sourceFile: definition.source,
        },
      )
    },
    catch: fail,
  })
})
