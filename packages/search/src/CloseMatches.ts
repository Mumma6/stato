import { Array, Option } from "effect"
import type { SearchEntry } from "./SearchIndex.js"

export const normalize = (text: string): string => {
  return text.normalize("NFKC").toLocaleLowerCase("en")
}

export const correctableWord = (word: string): boolean => {
  return /^\p{L}[\p{L}\p{N}_.]{3,63}$/u.test(word)
}

/** A single insertion, deletion, substitution or adjacent transposition. */
const oneEditApart = (left: string, right: string): boolean => {
  const first = Array.fromIterable(left)
  const second = Array.fromIterable(right)
  const shorter = first.length <= second.length ? first : second
  const longer = first.length <= second.length ? second : first
  if (longer.length - shorter.length > 1 || left === right) {
    return false
  }

  const offset = Option.getOrElse(
    Array.findFirstIndex(shorter, (letter, index) => {
      return letter !== longer[index]
    }),
    () => {
      return shorter.length
    },
  )

  if (shorter.length !== longer.length) {
    return shorter.slice(offset).join("") === longer.slice(offset + 1).join("")
  }

  if (shorter.slice(offset + 1).join("") === longer.slice(offset + 1).join("")) {
    return true
  }

  return (
    shorter[offset] === longer[offset + 1] &&
    shorter[offset + 1] === longer[offset] &&
    shorter.slice(offset + 2).join("") === longer.slice(offset + 2).join("")
  )
}

interface CloseMatch {
  readonly title: string
  readonly url: string
  readonly excerpt: string
  readonly matchedTerm: string
  readonly score: number
}

/** Use names a reader can navigate to and keep every other term in the same context. */
export const closeMatchFor = (
  entry: SearchEntry,
  terms: ReadonlyArray<string>,
): CloseMatch | undefined => {
  const page = normalize(entry.title)
  const match = (
    label: string,
    context: string,
    title: string,
    url: string,
    excerpt: string,
    priority: number,
  ): CloseMatch | undefined => {
    const missing = terms.filter((term) => {
      return !context.includes(term)
    })

    const typo = missing[0]
    if (missing.length !== 1 || !typo || !correctableWord(typo)) {
      return undefined
    }

    const tokens = label.match(/[\p{L}\p{N}_]+(?:\.[\p{L}\p{N}_]+)*/gu) ?? []
    const words = tokens.flatMap((token) => {
      return token.includes(".") && !typo.includes(".") ? token.split(".") : [token]
    })
    const word = words.find((word) => {
      const normalized = normalize(word)
      return (
        correctableWord(normalized) &&
        (typo.match(/\p{N}+/gu) ?? []).join(".") ===
          (normalized.match(/\p{N}+/gu) ?? []).join(".") &&
        oneEditApart(typo, normalized)
      )
    })

    if (word === undefined) {
      return undefined
    }

    return { title, url, excerpt, matchedTerm: word, score: priority }
  }

  const pageMatch = Array.reduce(
    entry.symbols ?? [],
    match(entry.title, page, entry.title, entry.url, entry.description, 60),
    (best, symbol) => {
      return (
        match(
          symbol,
          `${page} ${normalize(symbol)}`,
          entry.title,
          entry.url,
          entry.description,
          95,
        ) ?? best
      )
    },
  )

  return Array.reduce(entry.headings, pageMatch, (best, heading) => {
    const context = `${page} ${normalize(heading.title)} ${normalize(heading.text ?? "")}`
    const title = `${entry.title} › ${heading.title}`
    const headingMatch = match(heading.title, context, title, heading.url, entry.description, 50)
    const section = headingMatch && (!best || headingMatch.score > best.score) ? headingMatch : best

    return Array.reduce(heading.declarations ?? [], section, (best, declaration) => {
      const candidate = match(
        declaration.name,
        `${context} ${normalize(declaration.name)}`,
        `${entry.title} › ${declaration.name}`,
        declaration.id === undefined
          ? heading.url
          : `${entry.url}#${encodeURIComponent(declaration.id)}`,
        declaration.detail.slice(0, 220),
        90,
      )

      return candidate && (!best || candidate.score > best.score) ? candidate : best
    })
  })
}
