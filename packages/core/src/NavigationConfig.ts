import { Schema } from "effect"

const NonEmpty = Schema.Trim.check(Schema.isNonEmpty())

/** A page route or an existing stable reference; fragments and assets are not page selections. */
export const NavigationTarget = NonEmpty.check(
  Schema.isPattern(/^(?:\/(?:[A-Za-z0-9_-]+\/)*|@ref\/[^\s?#]+)$/),
)

const NavigationGroup = Schema.Struct({
  title: NonEmpty,
  pages: Schema.Array(NavigationTarget).check(Schema.isMinLength(1)),
})

export const NavigationConfig = Schema.Array(NavigationGroup).check(Schema.isMinLength(1))

export type NavigationConfig = typeof NavigationConfig.Type
