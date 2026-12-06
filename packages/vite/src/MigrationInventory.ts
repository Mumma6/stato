import * as path from "node:path"
import { type DirectoryNavigation, type NavigationItem, routeFromPath } from "@stato/core"
import { Array, Effect, FileSystem, HashSet, Option, Schema } from "effect"
import { discoverFiles } from "./content.js"

interface MigrationIssue {
  readonly code: string
  readonly source: string
  readonly line?: number
  readonly detail: string
}

const inlineCode = /(?<![`\\])(`+)(?!`).*?(?<!`)\1(?!`)/gu
const mdxModule =
  /^ {0,3}(?:import\s+(?:["'{]|\*\s+as\b|[\w$]+(?:\s+from\s+|\s*,))|export\s+(?:[{*]|default\s+|(?:const|let|var|class|(?:async\s+)?function)\s+[\w$]))/u

const reviewMarkdown = (source: string, text: string) => {
  const opening = /^ {0,3}(`{3,}|~{3,})(.*)$/u
  const lines = text.split(/\r?\n/)
  const initial = { fence: "", frontmatter: lines[0]?.trim() === "---" }
  const [, findings] = Array.mapAccum(
    lines,
    initial,
    (state, line, index): readonly [typeof initial, ReadonlyArray<MigrationIssue>] => {
      const issue = (code: string, detail: string) => {
        return [{ code, source, line: index + 1, detail }]
      }

      if (state.frontmatter) {
        return [{ ...state, frontmatter: index === 0 || !/^---\s*$/.test(line) }, []]
      }

      const delimiter = opening.exec(line)
      const marker = delimiter?.[1]

      if (state.fence !== "") {
        const closing =
          marker !== undefined &&
          marker[0] === state.fence[0] &&
          marker.length >= state.fence.length &&
          (delimiter?.[2] ?? "").trim() === ""

        return [closing ? { ...state, fence: "" } : state, []]
      }

      if (marker !== undefined) {
        return [
          { ...state, fence: marker },
          delimiter?.[2]?.trim().split(/\s+/)[0] === "mermaid"
            ? issue(
                "mermaid-fence",
                "Keep this fence and configure a static diagram renderer, or replace it with an accessible image.",
              )
            : [],
        ]
      }

      const prose = line.replace(inlineCode, " ")

      if (source.endsWith(".mdx") && mdxModule.test(prose)) {
        return [
          state,
          issue(
            "mdx-module",
            "Review the imported or exported code and replace the associated MDX component.",
          ),
        ]
      }

      if (/<\/?(?:[A-Za-z][\w.:-]*(?:\s|\/?>)|>)/.test(prose)) {
        return [
          state,
          issue(
            "mdx-component",
            "Review JSX or inline HTML. Use supported Markdown and Stato components.",
          ),
        ]
      }

      if (/^\s*:{2,}[\w-]/.test(prose) || /^\s*\[!\w+\]/.test(prose)) {
        return [
          state,
          issue("markdown-directive", "Check this directive against Stato's supported components."),
        ]
      }

      if (source.endsWith(".mdx") && /(?<!\\)\{(?!#)[^{}]+\}/.test(prose)) {
        return [
          state,
          issue(
            "mdx-expression",
            "Replace the expression with Markdown, a source-backed example, or a supported component.",
          ),
        ]
      }

      return [state, []]
    },
  )

  return Array.flatten(findings)
}

const OldMetadata = Schema.fromJsonString(
  Schema.StructWithRest(
    Schema.Struct({
      title: Schema.optionalKey(Schema.String),
      defaultOpen: Schema.optionalKey(Schema.Boolean),
      pages: Schema.optionalKey(Schema.Array(Schema.String)),
    }),
    [Schema.Record(Schema.String, Schema.Unknown)],
  ),
)

interface Group {
  readonly section?: string
  readonly items: ReadonlyArray<NavigationItem>
}

const fromMetadata = (
  source: string,
  metadata: typeof OldMetadata.Type,
  files: ReadonlyArray<string>,
) => {
  const folder = path.posix.dirname(source)
  const fileSet = HashSet.fromIterable(files)
  const groups: ReadonlyArray<Group> = [{ items: [] }]
  const state = Array.reduce(
    metadata.pages ?? [],
    {
      groups,
      index: false,
      issues: Array.empty<MigrationIssue>(),
    },
    (state, entry) => {
      const section = /^---(.+?)---$/.exec(entry)?.[1]?.trim()

      if (section) {
        return { ...state, groups: [...state.groups, { section, items: [] }] }
      }

      if (entry === "index" && state.groups.length === 1 && state.groups[0]?.items.length === 0) {
        return { ...state, index: true }
      }

      const prefix = path.posix.join(folder, entry)
      const local = /^[A-Za-z0-9_-]+$/.test(entry)
      const page =
        HashSet.has(fileSet, `${prefix}.md`) ||
        HashSet.has(fileSet, `${prefix}.mdx`) ||
        entry === "index"
      const directory =
        local &&
        Array.some(files, (file) => {
          return file.startsWith(`${prefix}/`)
        })

      if (!local || (!page && !directory) || (page && directory)) {
        return {
          ...state,
          issues: [
            ...state.issues,
            {
              source,
              code: "navigation-review",
              detail: `Review metadata entry ${JSON.stringify(entry)}. Use a unique local page or directory, or select a generated identity explicitly.`,
            },
          ],
        }
      }

      return {
        ...state,
        groups: Array.map(state.groups, (group, index) => {
          return index === state.groups.length - 1
            ? { ...group, items: [...group.items, directory ? { directory: entry } : entry] }
            : group
        }),
      }
    },
  )
  const items = Array.flatMap(state.groups, (group): ReadonlyArray<NavigationItem> => {
    return group.section && group.items.length > 0
      ? [{ section: group.section, items: group.items }]
      : group.items
  })
  const proposed: DirectoryNavigation = {
    ...(metadata.title === undefined ? {} : { title: metadata.title }),
    ...(metadata.defaultOpen === undefined ? {} : { collapsed: !metadata.defaultOpen }),
    ...(state.index ? { index: "index" } : {}),
    ...(metadata.pages === undefined ? {} : { items }),
  }
  const unknown = Array.filter(Object.keys(metadata), (key) => {
    return key !== "title" && key !== "defaultOpen" && key !== "pages"
  })

  return {
    source,
    destination: path.posix.join(folder, "nav.json"),
    proposed,
    issues: [
      ...state.issues,
      ...Array.map(unknown, (key) => {
        return {
          source,
          code: "metadata-review",
          detail: `Review unsupported metadata field ${JSON.stringify(key)}.`,
        }
      }),
    ],
  }
}

export const inspectMigration = Effect.fn("stato.inspectMigration")(function* (
  root: string,
  publicDirectory?: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const files = yield* discoverFiles(root)
  const routes = yield* Effect.forEach(
    Array.filter(files, (file) => {
      return /\.mdx?$/.test(file)
    }),
    (source) => {
      return Effect.gen(function* () {
        const destination = source.replace(/\.mdx$/, ".md")
        const text = yield* fileSystem.readFileString(path.join(root, source))
        const route = yield* routeFromPath(destination).pipe(Effect.option)
        const issues = reviewMarkdown(source, text)

        return {
          source,
          destination,
          ...(Option.isSome(route) ? { route: route.value } : {}),
          issues: Option.isSome(route)
            ? issues
            : [
                ...issues,
                {
                  code: "route-review",
                  source,
                  detail:
                    "Choose a portable path and add a route alias if the page has a public address.",
                },
              ],
        }
      })
    },
  )
  const metadata = yield* Effect.forEach(
    Array.filter(files, (file) => {
      return path.posix.basename(file) === "meta.json"
    }),
    (source) => {
      return Effect.gen(function* () {
        const raw = yield* fileSystem.readFileString(path.join(root, source))
        const decoded = yield* Schema.decodeUnknownEffect(OldMetadata)(raw).pipe(Effect.option)

        return Option.match(decoded, {
          onSome: (value) => {
            return fromMetadata(source, value, files)
          },
          onNone: () => {
            return {
              source,
              issues: [
                {
                  code: "metadata-invalid",
                  source,
                  detail:
                    "Expected JSON metadata with a title, optional defaultOpen and an array of page entries.",
                },
              ],
            }
          },
        })
      })
    },
  )

  return {
    pages: routes,
    metadata,
    publicAssets: publicDirectory === undefined ? [] : yield* discoverFiles(publicDirectory),
  }
})
