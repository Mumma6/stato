import { Array, HashMap, Option, Result } from "effect"
import type { Markdown } from "effect/ui/html"

export const codeLineAnnotationSuffix = /(?:^| +)(lines=.*)$/u

type Annotations = HashMap.HashMap<number, "+" | "-" | "!">

export const codeLineAnnotations = (
  block: Markdown.CodeBlock,
): Result.Result<Annotations, string> => {
  const specification = Option.getOrUndefined(block.meta)?.match(codeLineAnnotationSuffix)?.[1]
  const lineCount = block.value.replace(/(?:\r\n|\r|\n)$/u, "").split(/\r\n|\r|\n/u).length
  const annotations = HashMap.empty<number, "+" | "-" | "!">()

  if (specification === undefined) {
    return Result.succeed(annotations)
  }

  const ranges = specification.match(/^lines="([^"]+)"$/u)?.[1]

  if (ranges === undefined) {
    return Result.fail('Expected lines="1:+,2:-,3-4:!".')
  }

  return Array.reduce<string, Result.Result<Annotations, string>>(
    ranges.split(","),
    Result.succeed(annotations),
    (result, range) => {
      return Result.flatMap(result, (annotations) => {
        const match = range.match(/^([1-9]\d*)(?:-([1-9]\d*))?:([+!-])$/u)
        const start = Number(match?.[1])
        const end = match?.[2] === undefined ? start : Number(match[2])
        const marker = match?.[3]

        if (
          (marker !== "+" && marker !== "-" && marker !== "!") ||
          !Number.isSafeInteger(start) ||
          !Number.isSafeInteger(end) ||
          end < start ||
          end > lineCount
        ) {
          return Result.fail(
            `Invalid code line annotation "${range}" for a ${lineCount}-line fence.`,
          )
        }

        const indices = Array.range(start - 1, end - 1)

        if (
          Array.some(indices, (index) => {
            return HashMap.has(annotations, index)
          })
        ) {
          return Result.fail(`Overlapping code line annotation "${range}".`)
        }

        return Result.succeed(
          Array.reduce<number, Annotations>(indices, annotations, (annotations, index) => {
            return HashMap.set(annotations, index, marker)
          }),
        )
      })
    },
  )
}
