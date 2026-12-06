import { Cause, Context, Effect, Option, Schema } from "effect"
import { ContentError } from "./ContentError.js"

export const verifySchemaExample = Effect.fn("stato.verifySchemaExample")(function* (
  owner: string,
  source: string,
  reference: string,
  text: string,
  schema: Option.Option<Schema.Top>,
) {
  const failure = (code: string, detail: string) => {
    return new ContentError({
      source: owner,
      code,
      detail: `JSON example "${source}" for ${reference}: ${detail}`,
    })
  }

  if (Option.isNone(schema)) {
    return yield* failure(
      "stato.example-schema-reference",
      "Select a published Schema with this identity in your references module.",
    )
  }

  const input = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))(text).pipe(
    Effect.mapError((error) => {
      return failure("stato.example-json", `Invalid JSON. ${error.message}`)
    }),
  )

  const definition = schema.value

  yield* Effect.suspend(() => {
    return Schema.decodeUnknownEffect(definition, { errors: "all" })(input)
  }).pipe(
    // Schema selections are loaded dynamically. Supply no application or compiler services.
    Effect.updateContext<never, unknown>(() => {
      return Context.makeUnsafe(Context.empty().mapUnsafe)
    }),
    Effect.timeout("3 seconds"),
    Effect.mapError((error) => {
      return failure(
        "stato.example-schema",
        Cause.isTimeoutError(error) ? "Schema validation timed out." : error.message,
      )
    }),
    Effect.catchDefect(() => {
      return failure(
        "stato.example-schema-decoder",
        "The Schema decoder could not complete. Use a decoder that requires no application services.",
      )
    }),
  )
})
