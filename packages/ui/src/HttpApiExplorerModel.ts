import { Schema } from "effect"

export const HttpApiTarget = Schema.URLFromString.check(
  Schema.makeFilter(
    (target) => {
      return (
        (target.protocol === "http:" || target.protocol === "https:") &&
        target.username === "" &&
        target.password === "" &&
        target.search === "" &&
        target.hash === ""
      )
    },
    { expected: "an HTTP(S) target without credentials, query or fragment" },
  ),
)

export class HttpApiRequestResult extends Schema.Class<HttpApiRequestResult>(
  "HttpApiRequestResult",
)({
  status: Schema.Number,
  body: Schema.String,
  message: Schema.String,
  successful: Schema.Boolean,
  messageKey: Schema.optionalKey(
    Schema.Literals([
      "requestCompleted",
      "requestFailed",
      "requestUnavailable",
      "responseTooLarge",
    ]),
  ),
}) {}
