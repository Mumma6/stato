import { Schema } from "effect"

export const Invite = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(2)),
  role: Schema.Literals(["reader", "editor"]),
})
