import { Array, HashSet, Iterable, Option, pipe } from "effect"
import type { Heading } from "./Document.js"

export const reservedPageAnchors = ["content", "sidebar", "toc", "top"] as const

export const anchorIdPattern = /^[\p{L}\p{M}\p{N}_-]+$/u

export const allocateHeadings = (
  headings: ReadonlyArray<{ readonly text: string; readonly level: number }>,
  pins: ReadonlyArray<string | undefined> = [],
  extraAnchors: ReadonlyArray<string> = [],
): ReadonlyArray<Heading> => {
  return Array.mapAccum(
    headings,
    HashSet.fromIterable([
      ...reservedPageAnchors,
      ...extraAnchors,
      ...Array.filter(pins, (id) => {
        return id !== undefined
      }),
    ]),
    (used, heading, index) => {
      const pinned = pins[index]

      if (pinned !== undefined) {
        return [used, { ...heading, id: pinned }]
      }
      const stem =
        heading.text
          .normalize("NFC")
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s_-]/gu, "")
          .trim()
          .replace(/[\s_]+/g, "-") || "section"

      const id = pipe(
        Iterable.range(2),
        Iterable.map((suffix) => {
          return `${stem}-${suffix}`
        }),
        Iterable.prepend(stem),
        Iterable.findFirst((candidate) => {
          return !HashSet.has(used, candidate)
        }),
        Option.getOrThrow,
      )

      return [HashSet.add(used, id), { ...heading, id }]
    },
  )[1]
}
