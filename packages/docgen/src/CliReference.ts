import type { CliDeclarationFact, DeclarationKey } from "@stato/core/declaration-catalog"
import { Array, Effect, Match, Option, Schema } from "effect"
import { CommandSpec } from "effect/cli"
import { CliDefinition } from "./CliDefinition.js"

type Step = DeclarationKey["path"][number]
type Parameter = CommandSpec.Flag | CommandSpec.Argument
type Scope = Extract<CliDeclarationFact, { kind: "cli-flag" }>["scope"]

export interface CliReading {
  readonly heading: string
  readonly anchor: string
  readonly path: ReadonlyArray<Step>
  readonly level: 2 | 3
  readonly description?: string
  readonly fact: CliDeclarationFact
}

const encodeAnchor = (value: string) => {
  return /^[a-z0-9]+$/u.test(value)
    ? value
    : `x_${Array.map([...value], (symbol) => {
        return symbol.codePointAt(0)?.toString(16)
      }).join("_")}`
}

const anchorFor = (path: ReadonlyArray<string>, suffix?: string) => {
  return `cli-${Array.map(path, encodeAnchor).join("--")}${suffix === undefined ? "" : `--${suffix}`}`
}

const commandSteps = (path: ReadonlyArray<string>): ReadonlyArray<Step> => {
  return Array.map(path, (key) => {
    return { kind: "command", key }
  })
}

const fallback = Match.type<CommandSpec.Fallback>().pipe(
  Match.tagsExhaustive({
    Default: () => {
      return "default" as const
    },
    DefaultEffect: () => {
      return "dynamic" as const
    },
    Config: () => {
      return "configuration" as const
    },
    Prompt: () => {
      return "prompt" as const
    },
  }),
)

const parameterFacts = (parameter: Parameter) => {
  const { variadic } = parameter
  return {
    input: parameter.typeName,
    required: parameter.required,
    fallback: Array.dedupe(Array.map(parameter.fallbacks, fallback)),
    ...(variadic === undefined
      ? {}
      : {
          repeat: {
            ...(variadic.min === undefined ? {} : { min: variadic.min }),
            ...(variadic.max === undefined ? {} : { max: variadic.max }),
          },
        }),
  }
}

const spellings = (flag: CommandSpec.Flag) => {
  return [
    `--${flag.name}`,
    ...Array.map(flag.aliases, (alias) => {
      return alias.length === 1 ? `-${alias}` : `--${alias}`
    }),
    ...(flag.negation === undefined ? [] : [`--${flag.negation}`]),
  ]
}

const readingFor = (
  spec: CommandSpec.Spec,
  alias: string | undefined,
): ReadonlyArray<CliReading> => {
  const command = commandSteps(spec.path)
  const spellingsByName = Array.groupBy(Array.flatMap(spec.flags, spellings), (name) => {
    return name
  })
  const flags = Array.flatMap(spec.flags, (flag): ReadonlyArray<CliReading> => {
    const names = spellings(flag)
    if (
      flag.hidden ||
      Array.some(names, (spelling) => {
        return (spellingsByName[spelling]?.length ?? 0) > 1
      })
    ) {
      return []
    }

    const scope: Scope =
      flag.scope._tag === "Local"
        ? "local"
        : flag.scope._tag === "Inherited"
          ? "inherited"
          : "global"
    const owner = flag.scope._tag === "Local" ? spec.path : (flag.scope.declaredBy ?? spec.path)

    return [
      {
        heading: `--${flag.name}`,
        anchor: anchorFor(spec.path, `flag-${encodeAnchor(flag.name)}`),
        path: [...commandSteps(owner), { kind: "flag", key: `${scope}:${flag.name}` }],
        level: 3,
        ...(flag.description === undefined ? {} : { description: flag.description }),
        fact: {
          kind: "cli-flag",
          ...parameterFacts(flag),
          scope,
          owner,
          occurrence: spec.path,
          aliases: Array.drop(names, 1),
          optionalValue: flag.optionalValue !== undefined,
        },
      },
    ]
  })
  const arguments_ = Array.map(spec.arguments, (argument, index): CliReading => {
    return {
      heading: argument.name,
      anchor: anchorFor(spec.path, `argument-${index + 1}`),
      path: [...command, { kind: "argument", key: String(index + 1) }],
      level: 3,
      ...(argument.description === undefined ? {} : { description: argument.description }),
      fact: {
        kind: "cli-argument",
        ...parameterFacts(argument),
        name: argument.name,
        position: index + 1,
      },
    }
  })

  const description = spec.description ?? spec.shortDescription

  return [
    {
      heading: spec.path.join(" "),
      anchor: anchorFor(spec.path),
      path: command,
      level: 2,
      ...(description === undefined ? {} : { description }),
      fact: { kind: "cli-command", command: spec.path, ...(alias === undefined ? {} : { alias }) },
    },
    ...flags,
    ...arguments_,
  ]
}

export const generateCliReference = Effect.fn("stato.generateCliReference")(function* (
  input: unknown,
) {
  const definition = yield* Schema.decodeUnknownEffect(CliDefinition)(input)
  const root = definition.command
  const visit = (
    path: ReadonlyArray<string>,
    alias: string | undefined,
  ): ReadonlyArray<CliReading> => {
    return Option.match(CommandSpec.resolve(root, path, { builtIns: [] }), {
      onNone: () => {
        return []
      },
      onSome: (spec) => {
        if (spec.unlisted) {
          return []
        }

        const spellings = Array.groupBy(
          Array.flatMap(spec.subcommands, ({ name, alias }) => {
            return alias === undefined ? [name] : [name, alias]
          }),
          (name) => {
            return name
          },
        )
        return [
          ...readingFor(spec, alias),
          ...Array.flatMap(spec.subcommands, (child) => {
            return child.unlisted || spellings[child.name]?.length !== 1
              ? []
              : visit(
                  [...path, child.name],
                  child.alias !== undefined && spellings[child.alias]?.length === 1
                    ? child.alias
                    : undefined,
                )
          }),
        ]
      },
    })
  }
  const readings = visit([root.name], undefined)

  return { definition, readings }
})
