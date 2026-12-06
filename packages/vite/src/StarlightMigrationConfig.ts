import { Array, Option } from "effect"
import { type ESTree, parseSync } from "vite"
import type { MigrationIssue } from "./MigrationMarkdown.js"

type Entry =
  | { readonly kind: "page"; readonly slug: string; readonly label?: string }
  | { readonly kind: "link"; readonly link: string; readonly label?: string }
  | { readonly kind: "directory"; readonly directory: string; readonly label?: string }
  | { readonly kind: "group"; readonly label: string; readonly items: ReadonlyArray<Entry> }

const fields = (node: ESTree.Node | undefined) => {
  return node?.type === "ObjectExpression" ? node.properties : []
}

const keyOf = (property: ESTree.ObjectExpression["properties"][number]) => {
  if (property.type !== "Property" || property.computed) {
    return undefined
  }

  return property.key.type === "Identifier" ? property.key.name : stringValue(property.key)
}

const valueFor = (node: ESTree.Node | undefined, key: string) => {
  const match = fields(node).find((property) => {
    return keyOf(property) === key
  })

  return match?.type === "Property" ? match.value : undefined
}

const stringValue = (node: ESTree.Node | undefined) => {
  return node?.type === "Literal" && typeof node.value === "string" ? node.value : undefined
}

const arrayEntries = (node: ESTree.Node | undefined) => {
  return node?.type === "ArrayExpression" ? node.elements : []
}

const configObject = (node: ESTree.Node | undefined) => {
  return node?.type === "CallExpression" ? node.arguments[0] : node
}

export const starlightConfiguration = (source: string, text: string) => {
  const issue = (detail: string, position = 0): MigrationIssue => {
    return {
      source,
      code: "starlight-config-review",
      line: text.slice(0, position).split("\n").length,
      detail,
    }
  }

  const parsed = parseSync(source, text)

  if (parsed.errors.length > 0) {
    return {
      source,
      locales: [],
      sidebar: [],
      issues: [issue("Review syntax in the Astro configuration.")],
    }
  }

  const statements = parsed.program.body
  const integrationImport = statements.find((statement) => {
    return statement.type === "ImportDeclaration" && statement.source.value === "@astrojs/starlight"
  })
  const integration =
    integrationImport?.type === "ImportDeclaration"
      ? integrationImport.specifiers.find((specifier) => {
          return specifier.type === "ImportDefaultSpecifier"
        })?.local.name
      : undefined
  const exported = statements.find((statement) => {
    return statement.type === "ExportDefaultDeclaration"
  })
  const astro =
    exported?.type === "ExportDefaultDeclaration" ? configObject(exported.declaration) : undefined
  const selected = arrayEntries(valueFor(astro, "integrations")).find((entry) => {
    return (
      integration !== undefined &&
      entry?.type === "CallExpression" &&
      entry.callee.type === "Identifier" &&
      entry.callee.name === integration
    )
  })
  const configuration = selected ?? undefined
  const starlight = configObject(configuration)

  if (starlight?.type !== "ObjectExpression") {
    return {
      source,
      locales: [],
      sidebar: [],
      issues: [
        issue(
          "Read Starlight integration options manually. Only a direct integration call with declarative options is inventoried.",
        ),
      ],
    }
  }

  const review = (
    items: ReturnType<typeof arrayEntries>,
  ): { readonly sidebar: ReadonlyArray<Entry>; readonly issues: ReadonlyArray<MigrationIssue> } => {
    const results = Array.map(
      items,
      (
        node,
      ): {
        readonly sidebar: ReadonlyArray<Entry>
        readonly issues: ReadonlyArray<MigrationIssue>
      } => {
        const current = node ?? undefined
        const slug = stringValue(current) ?? stringValue(valueFor(current, "slug"))
        const label = stringValue(valueFor(current, "label"))
        const link = stringValue(valueFor(current, "link"))
        const directory = stringValue(valueFor(valueFor(current, "autogenerate"), "directory"))
        const items = valueFor(current, "items")
        const attributes = Array.filter(fields(current), (field) => {
          return !["slug", "label", "link", "autogenerate", "items"].includes(keyOf(field) ?? "")
        })
        const extra = Array.map(attributes, (field) => {
          return issue(
            `Review sidebar attribute ${keyOf(field) ?? "spread or computed field"} manually.`,
            field.start,
          )
        })
        const optionalLabel = label === undefined ? {} : { label }

        if (slug !== undefined) {
          return { sidebar: [{ kind: "page", slug, ...optionalLabel }], issues: extra }
        }

        if (link !== undefined) {
          return { sidebar: [{ kind: "link", link, ...optionalLabel }], issues: extra }
        }

        if (directory !== undefined) {
          return { sidebar: [{ kind: "directory", directory, ...optionalLabel }], issues: extra }
        }

        if (label !== undefined && items?.type === "ArrayExpression") {
          const children = review(items.elements)

          return {
            sidebar: [{ kind: "group", label, items: children.sidebar }],
            issues: [...extra, ...children.issues],
          }
        }

        return {
          sidebar: [],
          issues: [
            issue("Review a computed or unsupported sidebar entry manually.", current?.start),
          ],
        }
      },
    )

    return {
      sidebar: Array.flatMap(results, (result) => {
        return result.sidebar
      }),
      issues: Array.flatMap(results, (result) => {
        return result.issues
      }),
    }
  }

  const rawLocales = valueFor(starlight, "locales")
  const localBinding =
    rawLocales?.type === "Identifier"
      ? (Option.getOrUndefined(
          Array.findFirst(
            Array.flatMap(statements, (statement) => {
              const declaration =
                statement.type === "ExportNamedDeclaration" ? statement.declaration : statement

              return declaration?.type === "VariableDeclaration" && declaration.kind === "const"
                ? declaration.declarations
                : []
            }),
            (declarator) => {
              return declarator.id.type === "Identifier" && declarator.id.name === rawLocales.name
            },
          ),
        )?.init ?? undefined)
      : undefined
  const localeObject = localBinding ?? rawLocales
  const locales = Array.flatMap(fields(localeObject), (field) => {
    const key = keyOf(field)

    if (key === undefined || field.type !== "Property" || field.value.type !== "ObjectExpression") {
      return []
    }

    return [
      {
        key,
        label: stringValue(valueFor(field.value, "label")),
        language: stringValue(valueFor(field.value, "lang")),
        direction: stringValue(valueFor(field.value, "dir")),
      },
    ]
  })
  const sidebar = valueFor(starlight, "sidebar")
  const defaultLocale = valueFor(starlight, "defaultLocale")
  const base = valueFor(astro, "base")
  const reviewed = review(arrayEntries(sidebar))
  const otherOptions = Array.filter(fields(starlight), (field) => {
    return !["title", "locales", "defaultLocale", "sidebar"].includes(keyOf(field) ?? "")
  })

  return {
    source,
    title: stringValue(valueFor(starlight, "title")),
    base: stringValue(base),
    defaultLocale: stringValue(defaultLocale),
    locales,
    sidebar: reviewed.sidebar,
    issues: [
      ...reviewed.issues,
      ...(rawLocales !== undefined &&
      (localeObject?.type !== "ObjectExpression" || locales.length !== fields(localeObject).length)
        ? [
            issue(
              "Review dynamic locale definitions and confirm published locale URLs.",
              rawLocales.start,
            ),
          ]
        : []),
      ...(sidebar !== undefined && sidebar.type !== "ArrayExpression"
        ? [issue("Review computed sidebar configuration manually.", sidebar.start)]
        : []),
      ...(defaultLocale !== undefined && stringValue(defaultLocale) === undefined
        ? [issue("Review computed default locale manually.", defaultLocale.start)]
        : []),
      ...(base !== undefined && stringValue(base) === undefined
        ? [issue("Review computed Astro base manually.", base.start)]
        : []),
      ...Array.map(otherOptions, (field) => {
        return issue(
          `Review Starlight option ${keyOf(field) ?? "spread or computed field"} manually.`,
          field.start,
        )
      }),
    ],
  }
}
