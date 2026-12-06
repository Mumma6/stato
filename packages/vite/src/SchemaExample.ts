import { Array, Cause, Context, Data, Effect, Option, Schema, SchemaIssue } from "effect"

interface SchemaExampleIssue {
  readonly path: ReadonlyArray<string | number>
  readonly message: string
}

interface SchemaExampleDiagnostic {
  readonly code:
    | "stato.example-json"
    | "stato.example-schema"
    | "stato.example-schema-reference"
    | "stato.example-schema-decoder"
  readonly source: string
  readonly exampleFile: string
  readonly reference: string
  readonly detail: string
  readonly issues: ReadonlyArray<SchemaExampleIssue>
}

export class InvalidSchemaExamples extends Data.TaggedError("InvalidSchemaExamples")<{
  readonly diagnostics: ReadonlyArray<SchemaExampleDiagnostic>
}> {
  override get message() {
    return Array.join(
      Array.map(this.diagnostics, ({ source, detail }) => {
        return `${source}: ${detail}`
      }),
      "\n",
    )
  }
}

const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1()

export const verifySchemaExample = Effect.fn("stato.verifySchemaExample")(function* (
  owner: string,
  source: string,
  reference: string,
  text: string,
  schema: Option.Option<Schema.Top>,
) {
  const failure = (
    code: SchemaExampleDiagnostic["code"],
    detail: string,
    issues: ReadonlyArray<SchemaExampleIssue> = [],
  ): SchemaExampleDiagnostic => {
    return {
      source: owner,
      code,
      exampleFile: source,
      reference,
      detail: `JSON example "${source}" for ${reference}: ${detail}`,
      issues,
    }
  }

  if (Option.isNone(schema)) {
    return yield* Effect.fail(
      failure(
        "stato.example-schema-reference",
        "Select a published Schema with this identity in your references module.",
      ),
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
      if (Cause.isTimeoutError(error)) {
        return failure("stato.example-schema", "Schema validation timed out.")
      }

      const issues = Array.map(formatIssues(error.issue).issues, ({ path, message }) => {
        return {
          path: Array.map(path ?? [], (segment) => {
            const key = typeof segment === "object" ? segment.key : segment

            return typeof key === "symbol" ? String(key) : key
          }),
          message,
        }
      })

      return failure("stato.example-schema", error.message, issues)
    }),
    Effect.catchDefect(() => {
      return Effect.fail(
        failure(
          "stato.example-schema-decoder",
          "The Schema decoder could not complete. Use a decoder that requires no application services.",
        ),
      )
    }),
  )
})
