import * as path from "node:path"
import { routeFromPath } from "@stato/core"
import { markdownFacts } from "@stato/ui"
import { Array, Effect, FileSystem, Option, Record } from "effect"
import { MarkdownParser } from "effect/ui/html"
import { discoverFiles } from "./content.js"
import { type MigrationIssue, reviewMarkdown } from "./MigrationMarkdown.js"
import { starlightConfiguration } from "./StarlightMigrationConfig.js"

const contentRoot = "src/content/docs"
const configurations = [
  "astro.config.mjs",
  "astro.config.ts",
  "astro.config.js",
  "astro.config.mts",
]

const portableField = (field: string, value: string) => {
  switch (field) {
    case "title":
    case "description": {
      return value !== "" && !/^[>|[{&*!]/u.test(value)
    }
    case "draft": {
      return value === "true" || value === "false"
    }
    default: {
      return false
    }
  }
}

const frontmatterFor = (source: string, text: string) => {
  const opening = text.match(/^\uFEFF?---[ \t]*\r?\n/u)
  const metadata =
    opening === null ? undefined : /^(.*?)^---[ \t]*\r?$/msu.exec(text.slice(opening[0].length))
  const fields = Array.flatMap((metadata?.[1] ?? "").split(/\r?\n/u), (line, index) => {
    const field = line.match(/^([A-Za-z][A-Za-z0-9_-]*):[ \t]*(.*)$/u)

    if (!field?.[1]) {
      return []
    }

    return [{ field: field[1], value: field[2] ?? "", line: index + 2 }]
  })
  const body = opening && metadata ? text.slice(opening[0].length + metadata[0].length) : text

  return {
    fields: Array.map(fields, ({ field, value, line }) => {
      return { field, value, line, portable: portableField(field, value) }
    }),
    headings: markdownFacts(MarkdownParser.parseMarkdownLenient(body, { islands: {} }).document)
      .headings,
    issues: [
      ...(opening !== null && metadata === null
        ? [
            {
              source,
              line: 1,
              code: "frontmatter-review",
              detail: "Review the unclosed frontmatter.",
            },
          ]
        : []),
      ...Array.flatMap(fields, ({ field, value, line }) => {
        if (portableField(field, value)) {
          return []
        }

        return [
          {
            source,
            line,
            code: field === "slug" ? "route-review" : "frontmatter-review",
            detail:
              field === "slug"
                ? "Compare this Starlight slug with the proposed Stato route and preserve the old address with an alias."
                : `Review Starlight frontmatter ${field}; it requires a manual mapping or removal.`,
          },
        ]
      }),
    ] satisfies ReadonlyArray<MigrationIssue>,
  }
}

export const inspectStarlight = Effect.fn("stato.inspectStarlight")(function* (
  root: string,
  publicDirectory?: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const files = yield* discoverFiles(path.join(root, contentRoot))
  const existingFiles = Effect.fnUntraced(function* (directory: string) {
    return (yield* fileSystem.exists(directory)) ? yield* discoverFiles(directory) : []
  })
  const configSources = yield* Effect.filter(configurations, (source) => {
    return fileSystem.exists(path.join(root, source))
  })
  const source = configSources[0]
  const starlight =
    source === undefined
      ? {
          locales: [],
          sidebar: [],
          issues: [
            {
              source: "astro.config.*",
              code: "starlight-config-review",
              detail:
                "No supported Astro configuration file found. Confirm the source base and locale URLs manually.",
            },
          ],
        }
      : starlightConfiguration(source, yield* fileSystem.readFileString(path.join(root, source)))
  const configurationIssues =
    configSources.length > 1
      ? [
          {
            source: source ?? "astro.config.*",
            code: "starlight-config-review",
            detail: "Multiple Astro configurations found. Confirm which one the old site used.",
          },
        ]
      : []
  const collectionConfigs = yield* Effect.filter(
    [
      "src/content.config.ts",
      "src/content.config.js",
      "src/content/config.ts",
      "src/content/config.js",
    ],
    (source) => {
      return fileSystem.exists(path.join(root, source))
    },
  )
  const loaderIssues = Array.map(collectionConfigs, (source) => {
    return {
      source,
      line: 1,
      code: "starlight-loader-review",
      detail:
        "Check custom collection loaders and generated IDs against the published routes. The inventory reads conventional source paths only.",
    }
  })
  const routePages = yield* existingFiles(path.join(root, "src/pages"))
  const extraSources = Array.map(
    Array.filter(routePages, (name) => {
      return /\.(?:astro|mdx?|[cm]?[jt]sx?)$/u.test(name)
    }),
    (name) => {
      return {
        source: `src/pages/${name}`,
        line: 1,
        code: "astro-page-review",
        detail: "Review the page or endpoint separately. Inventory does not evaluate Astro routes.",
      }
    },
  )
  const localeKeys = Array.map(starlight.locales, ({ key }) => {
    return key
  })
  const pages = yield* Effect.forEach(
    Array.filter(files, (name) => {
      return /\.(?:mdx?|mdoc|astro)$/u.test(name)
    }),
    Effect.fnUntraced(function* (name) {
      const source = `${contentRoot}/${name}`
      const locale = name.split("/")[0]
      const text = yield* fileSystem.readFileString(path.join(root, source))

      if (!/\.mdx?$/u.test(name)) {
        return {
          source,
          issues: [
            {
              source,
              line: 1,
              code: "astro-page-review",
              detail: "Review this source format manually before moving it into Markdown.",
            },
          ],
        }
      }

      const destination = name.replace(/\.mdx$/u, ".md")
      const route = yield* Effect.option(routeFromPath(destination))
      const frontmatter = frontmatterFor(source, text)

      return {
        source,
        destination,
        ...(Option.isSome(route) ? { route: route.value } : {}),
        ...(locale !== undefined && localeKeys.includes(locale)
          ? { locale }
          : localeKeys.includes("root")
            ? { locale: "root" }
            : {}),
        ...frontmatter,
        issues: [
          ...frontmatter.issues,
          ...reviewMarkdown(source, text),
          ...(Option.isNone(route)
            ? [
                {
                  source,
                  code: "route-review",
                  detail:
                    "Choose a portable destination path and compare it with the published Starlight route.",
                },
              ]
            : []),
        ],
      }
    }),
  )
  const contentAssets = Array.map(
    Array.filter(files, (name) => {
      return !/\.(?:mdx?|mdoc|astro)$/u.test(name)
    }),
    (name) => {
      return `${contentRoot}/${name}`
    },
  )
  const sourceAssets = Array.map(yield* existingFiles(path.join(root, "src/assets")), (name) => {
    return `src/assets/${name}`
  })

  const configurationReview = [
    ...starlight.issues,
    ...configurationIssues,
    ...loaderIssues,
    ...extraSources,
  ]
  const issues = [
    ...configurationReview,
    ...Array.flatMap(pages, (page) => {
      return page.issues
    }),
  ]
  const issueCounts = Record.map(
    Array.groupBy(issues, (issue) => {
      return issue.code
    }),
    Array.length,
  )

  return {
    pages,
    metadata: [],
    issueCounts,
    starlight: {
      ...starlight,
      contentRoot,
      issues: configurationReview,
    },
    publicAssets:
      publicDirectory === undefined
        ? yield* existingFiles(path.join(root, "public"))
        : yield* discoverFiles(publicDirectory),
    sourceAssets: [...contentAssets, ...sourceAssets],
  }
})
