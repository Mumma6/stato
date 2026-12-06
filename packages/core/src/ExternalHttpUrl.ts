import { Option, Schema } from "effect"

export const ExternalHttpUrl = Schema.String.check(
  Schema.makeFilter(
    (value) => {
      return Option.exists(Schema.decodeUnknownOption(Schema.URLFromString)(value), (url) => {
        return (
          /^https?:\/\//i.test(value) &&
          !/[\s\\]/u.test(value) &&
          (url.protocol === "https:" || url.protocol === "http:") &&
          !url.username &&
          !url.password
        )
      })
    },
    { expected: "an absolute HTTP(S) URL without credentials" },
  ),
)
