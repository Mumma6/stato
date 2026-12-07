import { Array, Option } from "effect"
import type { DeclarationKey } from "./DeclarationCatalog.js"
import type { UrlInventory } from "./UrlInventory.js"

export const editionPageAt = (inventory: UrlInventory, address: string, fragment?: string) => {
  if (!address.startsWith(inventory.base)) {
    return undefined
  }

  const route = `/${address.slice(inventory.base.length)}`
  const page = inventory.pages.find((entry) => {
    return entry.route === route || entry.aliases.includes(route)
  })
  if (!page) {
    return undefined
  }

  const anchor =
    fragment === undefined
      ? undefined
      : page.anchors.find((entry) => {
          return entry.id === fragment || entry.aliases.includes(fragment)
        })

  return { page, route: `${inventory.base}${page.route.slice(1)}`, anchor }
}

type Citation = { readonly route: string; readonly fragment?: string }
type Resolution =
  | { readonly kind: "exact"; readonly citation: Citation }
  | { readonly kind: "parent"; readonly citation: Citation }
  | { readonly kind: "unavailable"; readonly citation: Citation }

export const editionDeclarationTarget = (
  key: DeclarationKey,
  find: (key: DeclarationKey) => Citation | undefined,
  page: Citation | undefined,
  landing: Citation,
): Resolution => {
  const match = find(key)
  if (match !== undefined) {
    return { kind: "exact", citation: match }
  }

  const parent = Array.findFirst(
    Array.makeBy(key.path.length, (index) => {
      return key.path.slice(0, key.path.length - index - 1)
    }),
    (path) => {
      return Option.fromUndefinedOr(find({ ...key, path }))
    },
  )
  if (Option.isSome(parent)) {
    return { kind: "parent", citation: parent.value }
  }

  return page === undefined
    ? { kind: "unavailable", citation: landing }
    : { kind: "parent", citation: page }
}
