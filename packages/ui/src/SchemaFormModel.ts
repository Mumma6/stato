import { type EnhancementMessages, englishEnhancementMessages, readerMessage } from "@stato/core"
import { Array, Data, Option, Record, Result, Schema } from "effect"

export class SchemaFormField extends Schema.Class<SchemaFormField>("SchemaFormField")({
  path: Schema.Array(Schema.String),
  label: Schema.String,
  description: Schema.String,
  kind: Schema.Literals(["object", "string", "number", "boolean", "choice", "json"]),
  optional: Schema.Boolean,
  choices: Schema.Array(Schema.String),
  limitation: Schema.String,
}) {}

export const fieldKey = (path: ReadonlyArray<string>) => {
  return JSON.stringify(path)
}

export const childFields = (
  fields: ReadonlyArray<SchemaFormField>,
  path: ReadonlyArray<string>,
) => {
  return Array.filter(fields, (field) => {
    return (
      field.path.length === path.length + 1 &&
      Array.every(path, (part, index) => {
        return field.path[index] === part
      })
    )
  })
}

export class FormInputError extends Data.TaggedError("FormInputError")<{
  readonly field: string
  readonly message: string
}> {}

/** Build the encoded input only. The original Schema still owns all validation. */
export const formInput = (
  fields: ReadonlyArray<SchemaFormField>,
  values: Readonly<Record<string, string>>,
  included: Readonly<Record<string, boolean>>,
  labels: EnhancementMessages = englishEnhancementMessages,
) => {
  const read = (
    field: SchemaFormField,
  ): Result.Result<Option.Option<Schema.Json>, FormInputError> => {
    const key = fieldKey(field.path)

    if (field.optional && !included[key]) {
      return Result.succeed(Option.none())
    }

    if (field.kind === "object") {
      return Result.gen(function* () {
        const entries = yield* Result.all(
          Array.map(childFields(fields, field.path), (child) => {
            return read(child).pipe(
              Result.map((value) => {
                return Option.map(value, (value) => {
                  return [Option.getOrThrow(Array.last(child.path)), value] as const
                })
              }),
            )
          }),
        )

        return Option.some(
          Record.fromEntries(
            Array.flatMap(entries, (entry) => {
              return Option.toArray(entry)
            }),
          ),
        )
      })
    }

    const value = values[key] ?? (field.kind === "boolean" ? "false" : (field.choices[0] ?? ""))

    if (field.kind === "string") {
      return Result.succeed(Option.some(value))
    }

    const codec =
      field.kind === "number"
        ? Schema.fromJsonString(Schema.Number)
        : Schema.fromJsonString(Schema.Json)

    return Schema.decodeUnknownResult(codec)(value).pipe(
      Result.map(Option.some),
      Result.mapError(() => {
        return new FormInputError({
          field: key,
          message: readerMessage(
            field.kind === "number" ? labels.numberRequired : labels.jsonRequired,
            "field",
            field.label,
          ),
        })
      }),
    )
  }

  return Option.match(Array.head(fields), {
    onNone: () => {
      return Result.fail(new FormInputError({ field: "", message: labels.formUnavailable }))
    },
    onSome: (root) => {
      return read(root).pipe(
        Result.map((value) => {
          return Option.getOrElse(value, () => {
            return null
          })
        }),
      )
    },
  })
}
