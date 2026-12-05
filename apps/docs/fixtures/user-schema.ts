import { Schema } from "effect"

/** Browser-safe schemas shared by the API, references and interactive explorer. */
export const User = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
}).annotate({ identifier: "User", description: "A user returned by the example API." })

export const CreateUser = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(2)).annotate({ description: "The display name." }),
  role: Schema.optionalKey(Schema.Literals(["reader", "editor"])),
  newsletter: Schema.optionalKey(Schema.Boolean),
  profile: Schema.optionalKey(
    Schema.Struct({
      city: Schema.String.check(Schema.isMinLength(1)),
      age: Schema.optionalKey(Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 150 }))),
    }),
  ),
}).annotate({ identifier: "CreateUser", description: "The JSON request used to create a user." })

export class UserNotFound extends Schema.TaggedError<UserNotFound>()("UserNotFound", {
  message: Schema.String,
}) {}
