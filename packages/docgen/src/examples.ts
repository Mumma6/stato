import { Array, Data, Effect, FileSystem, HashMap, Option, Path, Schema } from "effect"

export const ExampleIssue = Schema.Struct({
  source: Schema.String,
  fenceLine: Schema.Number,
  snippetLine: Schema.Number,
  detail: Schema.String,
})

export class InvalidExamples extends Data.TaggedError("InvalidExamples")<{
  readonly issues: ReadonlyArray<typeof ExampleIssue.Type>
}> {
  override get message() {
    return Array.join(
      Array.map(this.issues, (issue) => {
        return `${issue.source}:${issue.fenceLine} (snippet line ${issue.snippetLine}): ${issue.detail}`
      }),
      "\n",
    )
  }
}

const sourceFailure = (source: string) => {
  return (cause: unknown) => {
    return new InvalidExamples({
      issues: [
        {
          source,
          fenceLine: 1,
          snippetLine: 1,
          detail: cause instanceof Error ? cause.message : String(cause),
        },
      ],
    })
  }
}

const loadSnippets = Effect.fnUntraced(function* (source: string) {
  const fileSystem = yield* FileSystem.FileSystem
  const failure = sourceFailure(source)
  const Source = yield* Effect.tryPromise({
    try: () => {
      return import("@effect/doctest/Source")
    },
    catch: failure,
  })
  const content = yield* fileSystem.readFileString(source).pipe(Effect.mapError(failure))

  return Source.extract(content, Source.isMarkdown(source) ? "markdown" : "jsdoc")
})

export const inspectExamples = Effect.fnUntraced(function* (source: string) {
  const snippets = yield* loadSnippets(source)

  return Array.map(snippets, (snippet) => {
    return { fenceLine: snippet.line, snippetLine: 1 }
  })
})

/** Type-check marked examples without executing them. Vitest's official plugin owns execution. */
export const checkExamples = Effect.fn("stato.checkExamples")(function* (
  sourcePath: string,
  options: { readonly tsconfig: string },
) {
  const path = yield* Path.Path
  const source = path.resolve(sourcePath)
  const configFile = path.resolve(options.tsconfig)
  const failure = sourceFailure(source)
  const snippets = yield* loadSnippets(source)

  if (snippets.length === 0) {
    return { count: 0, snippets: [] }
  }

  const ts = yield* Effect.tryPromise({
    try: () => {
      return import("typescript")
    },
    catch: failure,
  })

  if (typeof ts.createCompilerHost !== "function" || !ts.sys) {
    return yield* failure(
      "Example verification requires the TypeScript compiler API. Install typescript@5.9.3 in the documentation project.",
    )
  }

  const files = Array.map(snippets, (snippet, index) => {
    return {
      file: path.join(path.dirname(source), `.stato-check-${path.basename(source)}-${index}.ts`),
      snippet,
    }
  })

  const issues = yield* Effect.try({
    try: () => {
      const config = ts.readConfigFile(configFile, ts.sys.readFile)

      const parsed = ts.parseJsonConfigFileContent(
        {
          ...config.config,
          files: Array.map(files, (entry) => {
            return entry.file
          }),
        },
        ts.sys,
        path.dirname(configFile),
      )

      const lookup = HashMap.fromIterable(
        Array.map(files, (entry) => {
          return [entry.file, entry.snippet] as const
        }),
      )

      const compilerOptions = {
        ...parsed.options,
        noEmit: true,
        incremental: false,
        composite: false,
      }

      const base = ts.createCompilerHost(compilerOptions)

      const host: import("typescript").CompilerHost = {
        ...base,
        fileExists: (name) => {
          return HashMap.has(lookup, name) || base.fileExists(name)
        },
        readFile: (name) => {
          return Option.match(HashMap.get(lookup, name), {
            onNone: () => {
              return base.readFile(name)
            },
            onSome: (snippet) => {
              return `${snippet.source}\nexport {}\n`
            },
          })
        },
        getSourceFile: (name, version, onError, shouldCreate) => {
          return Option.match(HashMap.get(lookup, name), {
            onNone: () => {
              return base.getSourceFile(name, version, onError, shouldCreate)
            },
            onSome: (snippet) => {
              return ts.createSourceFile(name, `${snippet.source}\nexport {}\n`, version, true)
            },
          })
        },
      }

      const program = ts.createProgram(
        Array.map(files, (entry) => {
          return entry.file
        }),
        compilerOptions,
        host,
      )

      const diagnostics = [
        ...(config.error ? [config.error] : []),
        ...parsed.errors,
        ...ts.getPreEmitDiagnostics(program),
      ]

      return Array.map(diagnostics, (diagnostic) => {
        const snippet = diagnostic.file
          ? Option.getOrUndefined(HashMap.get(lookup, diagnostic.file.fileName))
          : undefined

        return {
          source: snippet ? source : (diagnostic.file?.fileName ?? configFile),
          fenceLine:
            snippet?.line ??
            (diagnostic.file && diagnostic.start !== undefined
              ? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line + 1
              : 1),
          snippetLine:
            diagnostic.file && diagnostic.start !== undefined
              ? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line + 1
              : 1,
          detail: `TS${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`,
        }
      })
    },
    catch: failure,
  })

  if (issues.length > 0) {
    return yield* new InvalidExamples({ issues })
  }

  return {
    count: snippets.length,
    snippets: Array.map(snippets, (snippet) => {
      return { fenceLine: snippet.line, snippetLine: 1 }
    }),
  }
})
