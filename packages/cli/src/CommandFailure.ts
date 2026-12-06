import { Array, Option, Schema } from "effect"
import { CliError } from "effect/cli"

const ExpectedBuildFailures = Schema.Struct({
  errors: Schema.Array(
    Schema.Struct({
      _tag: Schema.Literals(["ContentError", "InvalidDocumentIndex", "InvalidSchemaExamples"]),
      plugin: Schema.Literal("stato"),
      message: Schema.String,
    }),
  ).check(Schema.isMinLength(1)),
})

export class CommandFailure extends Schema.TaggedError<CommandFailure>()("CommandFailure", {
  operation: Schema.String,
  source: Schema.String,
  detail: Schema.String,
  cause: Schema.optionalKey(Schema.Unknown),
}) {
  override get message() {
    return `${this.operation}: ${this.source}: ${this.detail}`
  }

  /** Native CLI rendering preserves the tagged failure and nonzero exit status. */
  override get [CliError.userMessage]() {
    return this.message
  }
}

/** Prefer original domain messages over the bundler's aggregate stack rendering. */
const failureDetail = (cause: unknown): string => {
  return Option.match(Schema.decodeUnknownOption(ExpectedBuildFailures)(cause), {
    onSome: ({ errors }) => {
      return Array.join(
        Array.map(errors, (error) => {
          return error.message
        }),
        "\n",
      )
    },
    onNone: () => {
      return cause instanceof Error ? cause.message : String(cause)
    },
  })
}

export const commandFailure = (operation: string, source: string) => {
  return (cause: unknown) => {
    return new CommandFailure({ operation, source, detail: failureDetail(cause), cause })
  }
}
