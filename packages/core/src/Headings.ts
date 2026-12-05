import { Array, HashSet, Iterable, Option, pipe } from "effect"
import type { Heading } from "./Document.js"

export const allocateHeadings = (
  headings: ReadonlyArray<{ readonly text: string; readonly level: number }>,
): ReadonlyArray<Heading> => {
  return Array.mapAccum(
    headings,
    HashSet.make("content", "sidebar", "toc", "top"),
    (used, heading) => {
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
