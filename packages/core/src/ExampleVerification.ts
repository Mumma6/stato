import { Schema } from "effect"

const FilePath = Schema.Trim.check(Schema.isNonEmpty())

/** Explicit selection: ordinary Markdown does not require the example toolchain. */
export class ExampleVerification extends Schema.Class<ExampleVerification>("ExampleVerification")({
  sources: Schema.NonEmptyArray(FilePath.check(Schema.isPattern(/\.(md|ts)$/))),
  tsconfig: FilePath,
  vitestConfig: FilePath,
}) {}
