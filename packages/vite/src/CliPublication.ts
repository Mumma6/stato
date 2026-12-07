import { type DocumentIndex, documentAnchorsFor, referenceIdentity } from "@stato/core"
import type { DeclarationRecord } from "@stato/core/declaration-catalog"
import type { CliReading, generateCliReference } from "@stato/docgen/references"
import { Array, Effect, HashMap, Match, Option } from "effect"
import { ContentError, parsePage } from "./content.js"

type Generated = Effect.Success<ReturnType<typeof generateCliReference>>

export interface CliDeclaration {
  readonly documentId: string
  readonly name: string
  readonly readings: ReadonlyArray<CliReading>
}

const escaped = (value: string) => {
  return value
    .trim()
    .replace(/[\s\p{Cc}]+/gu, " ")
    .replace(/[\\`*_{}[\]<>#!|&~]/gu, "\\$&")
}

const fallbackLabels = {
  default: "Configured default",
  dynamic: "Dynamic default",
  configuration: "Configuration fallback",
  prompt: "Prompt fallback",
}

const parameters = (reading: Extract<CliReading["fact"], { readonly input: string }>) => {
  const fallbacks = Array.map(reading.fallback, (kind) => {
    return fallbackLabels[kind]
  })
  const repeat = reading.repeat
  const lines = [
    escaped(reading.input),
    reading.required ? "Required on this input branch" : "Optional",
    ...fallbacks,
    ...(repeat === undefined
      ? []
      : [`Repeatable, minimum ${repeat.min ?? 0}, maximum ${repeat.max ?? "unbounded"}`]),
  ]

  return lines.join(" · ")
}

const facts = Match.type<CliReading["fact"]>().pipe(
  Match.discriminatorsExhaustive("kind")({
    "cli-command": ({ alias }) => {
      return alias === undefined ? "" : `Alias ${escaped(alias)}`
    },
    "cli-flag": (flag) => {
      const flags = Array.map(flag.aliases, escaped)
      return [
        parameters(flag),
        `${escaped(flag.scope)} · declared by ${escaped(flag.owner.join(" "))}`,
        ...(flags.length === 0 ? [] : [`Aliases ${flags.join(", ")}`]),
        ...(flag.optionalValue ? ["Value optional when the flag is supplied"] : []),
      ].join(" · ")
    },
    "cli-argument": (argument) => {
      return `Argument ${argument.position} · ${parameters(argument)}`
    },
  }),
)

export const cliPage = Effect.fn("stato.cliPage")(function* (entry: string, generated: Generated) {
  const { definition, readings } = generated
  if (readings.length === 0) {
    return yield* new ContentError({
      source: entry,
      detail: "Select a listed Effect CLI command as the reference root.",
    })
  }
  const markdown = Array.map(readings, (reading) => {
    return [
      `${"#".repeat(reading.level)} ${escaped(reading.heading)} {#${reading.anchor}}`,
      reading.description === undefined ? "" : escaped(reading.description),
      facts(reading.fact),
    ]
      .filter(Boolean)
      .join("\n\n")
  }).join("\n\n")
  const page = yield* parsePage(
    `${definition.route.slice(1)}index.md`,
    `---\ntitle: CLI reference\n---\n\n${markdown}`,
  )
  const { command: _command, name, route, referenceSources, ...metadata } = definition
  const document = {
    ...page.document,
    id: `cli:${entry}#${name}`,
    source: `${entry}#${name}`,
    reference: referenceIdentity("cli", name),
    route,
    metadata,
    ...(referenceSources === undefined ? {} : { referenceSources }),
  }

  return { document, body: page.body, catalog: { documentId: document.id, name, readings } }
})

export const cliCatalogFacts = (
  owner: string,
  index: DocumentIndex,
  base: string,
  declarations: ReadonlyArray<CliDeclaration>,
  source?: string,
): ReadonlyArray<DeclarationRecord> => {
  return Array.flatMap(declarations, ({ documentId, name, readings }) => {
    const document = Option.getOrUndefined(HashMap.get(index.byId, documentId))
    if (document === undefined || document.metadata.draft) {
      return []
    }

    const route = `${base}${document.route.slice(1)}`
    const anchors = documentAnchorsFor(document)
    const key = { package: owner, kind: "cli", name, path: [], side: "none" } as const
    const evidence = [
      {
        kind: "declared",
        basis: "effect-cli",
        ...(source === undefined ? {} : { location: { kind: "source" as const, path: source } }),
      },
    ] as const
    const groups = Array.groupBy(
      Array.filter(readings, ({ anchor }) => {
        return anchors.includes(anchor)
      }),
      ({ path }) => {
        return JSON.stringify(path)
      },
    )

    return [
      {
        key,
        citation: { route },
        evidence,
        facts: [],
        ...(document.metadata.description === undefined
          ? {}
          : { description: document.metadata.description }),
      },
      ...Array.map(Object.values(groups), ([first, ...others]): DeclarationRecord => {
        return {
          key: { ...key, path: first.path },
          citation: { route, fragment: first.anchor },
          ...(first.description === undefined ? {} : { description: first.description }),
          evidence,
          facts: [
            first.fact,
            ...Array.map(others, ({ fact }) => {
              return fact
            }),
          ],
        }
      }),
    ]
  })
}
