import * as path from "node:path"
import { type Document, decodePageMetadata, PageLayout, routeFromPath } from "@stato/core"
import {
  ContentIslands,
  MarkdownBody,
  markdownFacts,
  type PageBody,
  validateContentComponents,
} from "@stato/ui"
import { Array, Effect, FileSystem, Option, Order, Schema } from "effect"
import type { PlatformError } from "effect/PlatformError"
import { MarkdownParser } from "effect/ui/html"

import { ContentError } from "./ContentError.js"
import { applyHeadingAliases } from "./HeadingAliases.js"
import { type ComponentRegistry, componentIslands, expandComponents } from "./MarkdownComponents.js"

export { ContentError } from "./ContentError.js"

export interface Page {
  readonly document: Document
  readonly body: PageBody
  readonly markdown: string
}

const Frontmatter = Schema.Struct({
  title: Schema.Trim.check(Schema.isNonEmpty()),
  description: Schema.optionalKey(Schema.String),
  draft: Schema.optionalKey(Schema.Literals(["true", "false"])),
  order: Schema.optionalKey(Schema.NumberFromString.check(Schema.isFinite())),
  layout: Schema.optionalKey(PageLayout),
  headingAliases: Schema.optionalKey(Schema.String),
})

export const parsePage = Effect.fn("stato.parsePage")(function* (
  source: string,
  markdown: string,
  components?: ComponentRegistry,
) {
  const parsed = yield* Effect.try({
    try: () => {
      const page = MarkdownParser.parseMarkdownWithFrontmatter(markdown, {
        frontmatter: Frontmatter,
        islands: components ? componentIslands(components) : ContentIslands,
      })

      return components
        ? { ...page, document: { blocks: expandComponents(page.document.blocks, components) } }
        : page
    },
    catch: (cause) => {
      return new ContentError({
        source,
        detail: cause instanceof Error ? cause.message : String(cause),
      })
    },
  })

  yield* validateContentComponents(source, parsed.document).pipe(
    Effect.mapError((cause) => {
      return new ContentError({ source, detail: cause.message })
    }),
  )

  const raw = yield* Schema.decodeUnknownEffect(Frontmatter)(
    Option.getOrUndefined(parsed.frontmatter) ?? {},
  ).pipe(
    Effect.mapError((cause) => {
      return new ContentError({ source, detail: cause.message })
    }),
  )

  const { headingAliases, ...pageMetadata } = raw
  const metadata = yield* decodePageMetadata(source, {
    ...pageMetadata,
    draft: raw.draft === "true",
  }).pipe(
    Effect.mapError(({ cause }) => {
      return new ContentError({ source, detail: cause.message })
    }),
  )

  const route = yield* routeFromPath(source).pipe(
    Effect.mapError(() => {
      return new ContentError({
        source,
        detail: "Use .md files with letters, numbers, underscores or hyphens in path segments.",
      })
    }),
  )

  const facts = markdownFacts(parsed.document)
  const headings = yield* applyHeadingAliases(source, facts.headings, headingAliases)

  return {
    document: {
      id: `markdown:${source}`,
      source,
      route,
      metadata,
      ...facts,
      headings,
    },
    body: new MarkdownBody({ document: parsed.document }),
    markdown,
  } satisfies Page
})

export const discoverFiles = Effect.fn("stato.discoverFiles")(function* (root: string) {
  const fileSystem = yield* FileSystem.FileSystem

  const walk = (directory: string): Effect.Effect<ReadonlyArray<string>, PlatformError> => {
    return Effect.gen(function* () {
      const entries = yield* fileSystem.readDirectoryEntries(path.join(root, directory))

      const groups = yield* Effect.forEach(
        Array.sort(
          entries,
          Order.mapInput(Order.String, (entry: FileSystem.DirectoryEntry) => {
            return entry.name
          }),
        ),
        (entry) => {
          const relative = path.posix.join(directory, entry.name)

          if (entry.type === "Directory") {
            return walk(relative)
          }

          return Effect.succeed(entry.type === "File" ? [relative] : [])
        },
      )

      return Array.flatten(groups)
    })
  }

  return yield* walk("").pipe(
    Effect.mapError((cause) => {
      return new ContentError({ source: root, detail: cause.message })
    }),
  )
})

export const discoverPages = Effect.fn("stato.discoverPages")(function* (
  root: string,
  options: {
    readonly allowEmpty?: boolean
    readonly components?: ComponentRegistry | undefined
  } = {},
) {
  const fileSystem = yield* FileSystem.FileSystem

  if (options.allowEmpty && !(yield* fileSystem.exists(root))) {
    return []
  }

  const sources = Array.filter(yield* discoverFiles(root), (source) => {
    return source.endsWith(".md")
  })

  if (sources.length === 0 && !options.allowEmpty) {
    return yield* new ContentError({ source: root, detail: "No Markdown files found." })
  }

  return yield* Effect.forEach(sources, (source) => {
    return fileSystem.readFileString(path.join(root, source)).pipe(
      Effect.mapError((cause) => {
        return new ContentError({ source, detail: cause.message })
      }),
      Effect.flatMap((markdown) => {
        return parsePage(source, markdown, options.components)
      }),
    )
  })
})
