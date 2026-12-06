import { type Heading, reservedPageAnchors } from "@stato/core"
import { Array, Effect, HashMap, HashSet, Option } from "effect"
import { ContentError } from "./ContentError.js"

const entryPattern = /^([\p{L}\p{M}\p{N}_-]+)\s*=\s*([\p{L}\p{M}\p{N}_-]+)$/u

export const applyHeadingAliases = Effect.fnUntraced(function* (
  source: string,
  headings: ReadonlyArray<Heading>,
  declaration: string | undefined,
  layoutAnchors: ReadonlyArray<string> = [],
) {
  if (declaration === undefined) {
    return headings
  }

  const canonical = HashSet.fromIterable(
    Array.map(headings, (heading) => {
      return heading.id
    }),
  )
  const initial = {
    used: HashSet.union(
      canonical,
      HashSet.fromIterable([...reservedPageAnchors, ...layoutAnchors]),
    ),
    aliases: HashMap.empty<string, ReadonlyArray<string>>(),
  }
  const { aliases } = yield* Effect.reduce(
    declaration.split(","),
    () => {
      return initial
    },
    (state, entry) => {
      const [, alias, target] = entryPattern.exec(entry.trim()) ?? []

      if (alias === undefined || target === undefined) {
        return Effect.fail(
          new ContentError({
            source,
            detail: `Invalid heading alias "${entry.trim()}". Use old-id=canonical-id.`,
          }),
        )
      }

      if (!HashSet.has(canonical, target)) {
        return Effect.fail(
          new ContentError({
            source,
            detail: `Heading alias "#${alias}" targets missing heading "#${target}".`,
          }),
        )
      }

      if (HashSet.has(state.used, alias)) {
        return Effect.fail(
          new ContentError({
            source,
            detail: `Heading alias "#${alias}" collides with an existing anchor.`,
          }),
        )
      }

      const existing = Option.getOrElse(HashMap.get(state.aliases, target), () => {
        return []
      })

      return Effect.succeed({
        used: HashSet.add(state.used, alias),
        aliases: HashMap.set(state.aliases, target, [...existing, alias]),
      })
    },
  )

  return Array.map(headings, (heading) => {
    const ids = HashMap.get(aliases, heading.id)

    return Option.isSome(ids) ? { ...heading, aliases: ids.value } : heading
  })
})
