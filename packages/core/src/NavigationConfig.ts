import { Schema } from "effect"

const NonEmpty = Schema.Trim.check(Schema.isNonEmpty())

/** Canonical routes and stable reference identities are independent of placement. */
export const NavigationTarget = NonEmpty.check(
  Schema.isPattern(/^(?:\/(?:[A-Za-z0-9_-]+\/)*|@ref\/[^\s?#]+)$/),
)

const LocalName = NonEmpty.check(Schema.isPattern(/^[A-Za-z0-9_-]+$/))
const Selector = Schema.Union([NavigationTarget, LocalName])

interface NavigationSection {
  readonly section: string
  readonly items: ReadonlyArray<NavigationItem>
  readonly collapsed?: boolean
}

export type NavigationItem = string | { readonly directory: string } | NavigationSection

const Item: Schema.Codec<NavigationItem> = Schema.suspend(() => {
  return Schema.Union([
    Selector,
    Schema.Struct({ directory: LocalName }),
    Schema.Struct({
      section: NonEmpty,
      collapsed: Schema.optionalKey(Schema.Boolean),
      items: Schema.Array(Item).check(Schema.isMinLength(1)),
    }),
  ])
})

const Items = Schema.Array(Item)

export const DirectoryNavigation = Schema.Struct({
  title: Schema.optionalKey(NonEmpty),
  order: Schema.optionalKey(Schema.Finite),
  index: Schema.optionalKey(Schema.Union([Selector, Schema.Literal(false)])),
  collapsed: Schema.optionalKey(Schema.Boolean),
  items: Schema.optionalKey(Items),
})

export type DirectoryNavigation = typeof DirectoryNavigation.Type

export const DiscoveryNavigation = Schema.Struct({
  discover: Schema.optionalKey(Schema.Boolean),
  directoryMetadata: Schema.optionalKey(
    NonEmpty.check(Schema.isPattern(/^[A-Za-z0-9_-][A-Za-z0-9_.-]*\.json$/)),
  ),
  unlisted: Schema.optionalKey(Schema.Literals(["append", "omit", "error"])),
  items: Schema.optionalKey(Items),
})

export type DiscoveryNavigation = typeof DiscoveryNavigation.Type

export const LegacyNavigation = Schema.Array(
  Schema.Struct({
    title: NonEmpty,
    pages: Schema.Array(NavigationTarget).check(Schema.isMinLength(1)),
  }),
).check(Schema.isMinLength(1))

export const NavigationConfig = Schema.Union([DiscoveryNavigation, LegacyNavigation])

export type NavigationConfig = typeof NavigationConfig.Type

export const isLegacyNavigation = (
  navigation: NavigationConfig | undefined,
): navigation is typeof LegacyNavigation.Type => {
  return Array.isArray(navigation)
}

export interface DirectoryNavigationSource {
  readonly directory: string
  readonly source: string
  readonly metadata: DirectoryNavigation
  readonly mountRoot?: string
}
