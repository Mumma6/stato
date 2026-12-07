import { Schema } from "effect"
import { Route } from "effect/ui"

/** Only search is client-routed; documentation links keep normal page navigation. */
export const SearchRoute = Route.union({
  Search: Route.make("/search", {
    search: {
      q: Schema.optional(Schema.String),
      from: Schema.optional(Schema.String),
      package: Schema.optional(Schema.String),
      section: Schema.optional(Schema.String),
      release: Schema.optional(Schema.String),
      locale: Schema.optional(Schema.String),
      wider: Schema.optional(Schema.String),
    },
  }),
})
