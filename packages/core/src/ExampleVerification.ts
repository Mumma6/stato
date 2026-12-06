import { Schema } from "effect"

const FilePath = Schema.Trim.check(Schema.isNonEmpty())

const VerificationSettings = Schema.Struct({
  sources: Schema.NonEmptyArray(FilePath.check(Schema.isPattern(/\.(md|ts)$/))),
  mode: Schema.optionalKey(Schema.Literals(["type", "runtime", "both"])),
  tsconfig: Schema.optionalKey(FilePath),
  vitestConfig: Schema.optionalKey(FilePath),
}).check(
  Schema.makeFilter((selection) => {
    const mode = selection.mode ?? "both"

    if (mode !== "runtime" && selection.tsconfig === undefined) {
      return {
        path: ["tsconfig"],
        issue: "Set tsconfig for type-only or combined example verification.",
      }
    }

    if (mode !== "type" && selection.vitestConfig === undefined) {
      return {
        path: ["vitestConfig"],
        issue: "Set vitestConfig for runtime or combined example verification.",
      }
    }

    return undefined
  }),
)

/** Explicit selection: ordinary Markdown does not require the example toolchain. */
export class ExampleVerification extends Schema.Class<ExampleVerification>("ExampleVerification")(
  VerificationSettings,
) {}
