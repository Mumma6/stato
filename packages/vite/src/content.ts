import * as path from "node:path"
import {
  type Document,
  decodePageMetadata,
  GuideKey,
  GuideRevisionFields,
  PageLayout,
  PageMetadata,
  routeFromPath,
  type StatoConfig,
} from "@stato/core"
import {
  ContentIslands,
  headingNodes,
  MarkdownBody,
  markdownFacts,
  type PageBody,
  validateContentComponents,
} from "@stato/ui"
import { Array, Effect, FileSystem, Option, Order, Schema } from "effect"
import type { PlatformError } from "effect/PlatformError"
import { type Markdown, MarkdownParser } from "effect/ui/html"

import { ContentError } from "./ContentError.js"
import { applyHeadingAliases } from "./HeadingAliases.js"
import { resolveHeadingPins } from "./HeadingPins.js"
import { type ComponentRegistry, componentIslands, expandComponents } from "./MarkdownComponents.js"
import { expandPartials, PartialIsland } from "./MarkdownPartials.js"

export { ContentError } from "./ContentError.js"

export interface Page {
  readonly document: Document
  readonly body: PageBody
  readonly markdown: string
  readonly partialDependencies?: ReadonlyArray<string>
}

const Frontmatter = Schema.Struct({
  ...GuideRevisionFields,
  title: Schema.Trim.check(Schema.isNonEmpty()),
  description: Schema.optionalKey(Schema.String),
  socialImage: PageMetadata.fields.socialImage,
  draft: Schema.optionalKey(Schema.Literals(["true", "false"])),
  order: Schema.optionalKey(Schema.NumberFromString.check(Schema.isFinite())),
  layout: Schema.optionalKey(PageLayout),
  guideKey: Schema.optionalKey(GuideKey),
  headingAliases: Schema.optionalKey(Schema.String),
  tocTitleId: Schema.optionalKey(Schema.String),
  symbols: Schema.optionalKey(
    Schema.String.check(
      Schema.isPattern(/^[$\p{L}_][$\p{L}\p{N}_.]*(?:\s*,\s*[$\p{L}_][$\p{L}\p{N}_.]*)*$/u),
    ),
  ),
})

const MountedFrontmatter = Schema.Struct({
  ...Frontmatter.fields,
  packageMetadata: Schema.optionalKey(Schema.String),
})
const decodeMetadataJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.JsonObject))
const decodeJsonObject = Schema.decodeUnknownEffect(Schema.JsonObject)

export const parsePage = Effect.fn("stato.parsePage")(function* (
  source: string,
  markdown: string,
  components?: ComponentRegistry,
  metadataSchema?: Schema.Decoder<Schema.JsonObject>,
  partials?: {
    readonly root: string
    readonly development: boolean
    readonly fileSystem: FileSystem.FileSystem
  },
) {
  const vocabulary = components ? componentIslands(components) : ContentIslands
  const islands = partials === undefined ? vocabulary : { ...vocabulary, Include: PartialIsland }
  const expand = (document: Markdown.Document) => {
    return components
      ? { ...document, blocks: expandComponents(document.blocks, components) }
      : document
  }

  const parsed = yield* Effect.try({
    try: () => {
      const page = MarkdownParser.parseMarkdownWithFrontmatter(markdown, {
        frontmatter: metadataSchema === undefined ? Frontmatter : MountedFrontmatter,
        islands,
      })

      return { ...page, document: expand(page.document) }
    },
    catch: (cause) => {
      return new ContentError({
        source,
        detail: cause instanceof Error ? cause.message : String(cause),
      })
    },
  })

  const raw = yield* Schema.decodeUnknownEffect(MountedFrontmatter, { onExcessProperty: "error" })(
    Option.getOrUndefined(parsed.frontmatter) ?? {},
  ).pipe(
    Effect.mapError((cause) => {
      return new ContentError({ source, detail: cause.message })
    }),
  )

  const { guideKey, headingAliases, tocTitleId, symbols, packageMetadata, ...pageMetadata } = raw
  const metadata = yield* decodePageMetadata(source, {
    ...pageMetadata,
    draft: raw.draft === "true",
  }).pipe(
    Effect.mapError(({ cause }) => {
      return new ContentError({ source, detail: cause.message })
    }),
  )

  if (
    guideKey === undefined &&
    (metadata.sourceRevision !== undefined || metadata.translatedFromLocale !== undefined)
  ) {
    return yield* new ContentError({
      source,
      detail: "Guide revision evidence requires a guideKey.",
    })
  }

  const validatedMetadata =
    metadataSchema === undefined
      ? undefined
      : yield* decodeMetadataJson(packageMetadata ?? "{}").pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(metadataSchema, { onExcessProperty: "error" })),
          Effect.flatMap(decodeJsonObject),
          Effect.mapError((cause) => {
            return new ContentError({
              source,
              code: "stato.package-metadata",
              detail: `packageMetadata: ${cause.message}`,
            })
          }),
          Effect.catchDefect((cause) => {
            return Effect.fail(
              new ContentError({
                source,
                code: "stato.package-metadata",
                detail: `packageMetadata schema failed: ${String(cause)}`,
              }),
            )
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

  const included =
    partials === undefined || (metadata.draft && !partials.development)
      ? undefined
      : yield* expandPartials(
          parsed.document,
          source,
          partials.root,
          partials.fileSystem,
          (partial, markdown) => {
            return Effect.try({
              try: () => {
                return expand(MarkdownParser.parseMarkdown(markdown, { islands }))
              },
              catch: (cause) => {
                return new ContentError({
                  source: partial,
                  detail: cause instanceof Error ? cause.message : String(cause),
                })
              },
            })
          },
        )
  const expanded = included?.document ?? parsed.document

  yield* validateContentComponents(source, expanded).pipe(
    Effect.mapError((cause) => {
      return new ContentError({ source, detail: cause.message })
    }),
  )

  const nodes = headingNodes(expanded.blocks)

  if (
    tocTitleId !== undefined &&
    (metadata.layout === "landing" ||
      !Array.some(nodes, (node) => {
        return node.level === 2 || node.level === 3
      }))
  ) {
    return yield* new ContentError({
      source,
      detail: "tocTitleId requires a documentation page with at least one level 2 or 3 heading.",
    })
  }

  const { pins, body } = yield* resolveHeadingPins(source, expanded, nodes, tocTitleId)
  const layoutAnchors = tocTitleId === undefined ? [] : [tocTitleId]
  const facts = markdownFacts(body, pins, layoutAnchors)
  const links = Array.map(facts.links, (link) => {
    const index = /^#stato-partial:(\d+)$/u.exec(link.target)?.[1]
    const partial = index === undefined ? undefined : included?.links[Number(index)]

    return partial === undefined ? link : { ...link, partial }
  })
  const headings = yield* applyHeadingAliases(source, facts.headings, headingAliases, layoutAnchors)

  return {
    document: {
      id: `markdown:${source}`,
      source,
      route,
      metadata,
      ...facts,
      links,
      ...(guideKey === undefined ? {} : { guideKey }),
      ...(validatedMetadata === undefined ? {} : { packageMetadata: validatedMetadata }),
      headings,
      ...(tocTitleId === undefined ? {} : { tocTitleId }),
      ...(symbols === undefined ? {} : { symbols: symbols.split(/\s*,\s*/) }),
    },
    body: new MarkdownBody({ document: body }),
    markdown,
    ...(included === undefined ? {} : { partialDependencies: included.dependencies }),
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
    readonly guideSource?: StatoConfig["guideSource"]
    readonly allowEmpty?: boolean
    readonly development?: boolean
    readonly components?: ComponentRegistry | undefined
    readonly mount?: Omit<NonNullable<Document["mount"]>, "sourcePath">
    readonly metadataSchema?: Schema.Decoder<Schema.JsonObject>
  } = {},
) {
  const fileSystem = yield* FileSystem.FileSystem

  if (options.allowEmpty && !(yield* fileSystem.exists(root))) {
    return []
  }

  const sources = Array.filter(yield* discoverFiles(root), (source) => {
    return source.endsWith(".md") && !source.endsWith(".partial.md")
  })

  if (sources.length === 0 && !options.allowEmpty) {
    return yield* new ContentError({ source: root, detail: "No Markdown files found." })
  }

  const partialRoot = sources.length === 0 ? root : yield* fileSystem.realPath(root)

  return yield* Effect.forEach(sources, (source) => {
    const file = path.join(root, source)

    return Effect.gen(function* () {
      if (options.mount !== undefined && (yield* fileSystem.realPath(file)) !== file) {
        return yield* new ContentError({
          source: file,
          detail: "Mounted Markdown must resolve directly inside its configured source root.",
        })
      }

      return yield* fileSystem.readFileString(file)
    }).pipe(
      Effect.mapError((cause) => {
        return new ContentError({
          source: options.mount === undefined ? source : file,
          detail: cause.message,
        })
      }),
      Effect.flatMap((markdown) => {
        return parsePage(source, markdown, options.components, options.metadataSchema, {
          root: partialRoot,
          fileSystem,
          development: options.development ?? false,
        }).pipe(
          Effect.mapError((error) => {
            return options.mount === undefined
              ? error
              : new ContentError({
                  source: file,
                  detail: `Package ${options.mount.package}: ${error.detail}`,
                  ...(error.line === undefined ? {} : { line: error.line }),
                  ...(error.code === undefined ? {} : { code: error.code }),
                })
          }),
          Effect.map((page) => {
            const mapping = options.guideSource
            const guideSource =
              mapping === undefined
                ? {}
                : {
                    guideSource: {
                      mode: mapping.mode ?? "edit",
                      url: `${mapping.baseUrl.replace(/\/+$/, "")}/${[...(mapping.repositoryPath?.split("/") ?? []), ...source.split("/")].map(encodeURIComponent).join("/")}`,
                    },
                  }

            if (options.mount === undefined) {
              return { ...page, document: { ...page.document, ...guideSource } }
            }

            return {
              ...page,
              document: {
                ...page.document,
                ...guideSource,
                id: `markdown:${file}`,
                source: file,
                route: `${options.mount.route}${page.document.route.slice(1)}`,
                mount: { ...options.mount, sourcePath: source },
              },
            }
          }),
        )
      }),
    )
  })
})
