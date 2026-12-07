import { Array, Schema } from "effect"

const nonEmpty = Schema.Trim.check(Schema.isNonEmpty())
const relativeFile = Schema.String.check(
  Schema.makeFilter(
    (value) => {
      return (
        value !== "" &&
        !/[\\\p{Cc}]/u.test(value) &&
        value.split("/").every((part) => {
          return part !== "" && part !== "." && part !== ".." && !part.includes(":")
        })
      )
    },
    { expected: "a contained relative artifact path" },
  ),
)
export const CanonicalLocale = Schema.String.check(
  Schema.makeFilter(
    (value) => {
      try {
        return Intl.getCanonicalLocales(value)[0] === value
      } catch {
        return false
      }
    },
    { expected: "a canonical BCP 47 locale such as en or sv-SE" },
  ),
)

export const EditionOptions = Schema.Struct({
  package: nonEmpty,
  release: nonEmpty,
  locale: CanonicalLocale,
  lifecycle: Schema.Literals(["current", "supported", "archived", "preview"]),
})

export type EditionOptions = typeof EditionOptions.Type
export const editionDescriptorFilename = "stato-edition.json"

const descriptor = {
  format: Schema.Literal("stato-edition"),
  version: Schema.Literal(1),
  edition: EditionOptions,
  base: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/u)),
  files: Schema.Array(
    Schema.Struct({
      path: relativeFile,
      bytes: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
      sha256: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/u)),
    }),
  ).check(Schema.isMinLength(1)),
}

export const EditionDescriptor = Schema.Union([
  Schema.Struct({
    ...descriptor,
    coverage: Schema.Literal("indexed"),
    producer: Schema.Struct({
      name: Schema.Literals(["stato-docs", "@stato/vite"]),
      version: nonEmpty,
    }),
    siteManifest: Schema.Literal("stato-site.json"),
    urls: Schema.Literal("stato-urls.json"),
    declarations: Schema.Literal("stato-declarations.json"),
  }),
  Schema.Struct({
    ...descriptor,
    coverage: Schema.Literal("legacy"),
    producer: Schema.Struct({ name: nonEmpty, version: nonEmpty }),
    landing: relativeFile,
  }),
]).check(
  Schema.makeFilter(
    ({ files }) => {
      const paths = Array.map(files, (file) => {
        return file.path.toLowerCase()
      })

      return (
        !paths.includes(editionDescriptorFilename) && Array.dedupe(paths).length === paths.length
      )
    },
    { expected: "unique artifact paths excluding the descriptor itself" },
  ),
)

export type EditionDescriptor = typeof EditionDescriptor.Type
