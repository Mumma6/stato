import { Schema } from "effect"

export const ProjectSettings = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(2)).annotate({
    description: "The project name shown to members.",
  }),
  visibility: Schema.Literals(["private", "public"]).annotate({
    description: "Who can find the project.",
  }),
  notifications: Schema.optionalKey(Schema.Boolean).annotate({
    description: "Send members a notification when the project changes.",
  }),
}).annotate({
  identifier: "ProjectSettings",
  description: "The settings accepted when configuring a project.",
})
