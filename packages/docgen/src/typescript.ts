import type { ConfigurationShape } from "@effect/docgen/Configuration"
import type { DocEntry, Module, Namespace } from "@effect/docgen/Domain"
import { TypeScriptSource } from "@stato/core"
import { Array, Cause, Data, Effect, FileSystem, Layer, Path, Schema } from "effect"

export class TypeScriptReferenceError extends Data.TaggedError("TypeScriptReferenceError")<{
  readonly source: string
  readonly detail: string
}> {
  override get message() {
    return `${this.source}: ${this.detail}`
  }
}

const fence = (code: string) => {
  const delimiter = "`".repeat(
    Array.reduce(Array.fromIterable(code.matchAll(/^`+/gm)), 3, (length, match) => {
      return Math.max(length, match[0].length + 1)
    }),
  )

  return `${delimiter}ts\n${code}\n${delimiter}`
}

const entryMarkdown = (entry: DocEntry, depth: number): string => {
  return Array.join(
    [
      `${"#".repeat(depth)} ${entry.name}`,
      entry.doc.deprecated.length ? "**Deprecated.**" : "",
      entry.doc.description ?? "",
      fence(entry.signature),
      ...Array.map(entry.doc.examples, (example) => {
        return `**Example**\n\n${example.startsWith("```") || example.startsWith("~~~") ? example : fence(example)}`
      }),
      entry.doc.since.length ? `Since ${Array.join(entry.doc.since, ", ")}.` : "",
      `Declared at line ${entry.position.line}, column ${entry.position.column}.`,
    ],
    "\n\n",
  )
}

const namespaceMarkdown = (entry: Namespace, depth: number): string => {
  return Array.join(
    [
      `${"#".repeat(depth)} ${entry.name}`,
      entry.doc.description ?? "",
      ...Array.map([...entry.interfaces, ...entry.typeAliases], (child) => {
        return entryMarkdown(child, Math.min(depth + 1, 6))
      }),
      ...Array.map(entry.namespaces, (child) => {
        return namespaceMarkdown(child, Math.min(depth + 1, 6))
      }),
    ],
    "\n\n",
  )
}

const moduleMarkdown = (module: Module): string => {
  return Array.join(
    [
      module.doc.description ?? "",
      ...Array.map(
        [
          ...module.interfaces,
          ...module.typeAliases,
          ...module.functions,
          ...module.constants,
          ...module.exports,
        ],
        (entry) => {
          return entryMarkdown(entry, 2)
        },
      ),
      ...Array.map(module.classes, (entry) => {
        return Array.join(
          [
            entryMarkdown(entry, 2),
            ...Array.map(
              [...entry.properties, ...entry.methods, ...entry.staticMethods],
              (member) => {
                return entryMarkdown(member, 3)
              },
            ),
          ],
          "\n\n",
        )
      }),
      ...Array.map(module.namespaces, (entry) => {
        return namespaceMarkdown(entry, 2)
      }),
    ],
    "\n\n",
  )
}

/** Optional adapter: public docgen extraction only, never its CLI or example runner. */
export const generateTypeScriptReference = Effect.fn("stato.generateTypeScriptReference")(
  function* (root: string, input: unknown) {
    const selection = yield* Schema.decodeUnknownEffect(TypeScriptSource)(input).pipe(
      Effect.mapError((cause) => {
        return new TypeScriptReferenceError({ source: root, detail: cause.message })
      }),
    )

    const fileSystem = yield* FileSystem.FileSystem

    const path = yield* Path.Path

    const source = path.resolve(root, selection.source)

    const fail = (cause: unknown) => {
      return new TypeScriptReferenceError({
        source: selection.source,
        detail: cause instanceof Error ? cause.message : String(cause),
      })
    }

    const missingTool = (cause: unknown) => {
      return new TypeScriptReferenceError({
        source: selection.source,
        detail: `Install optional @effect/docgen@4.2.1 with compatible peers. ${String(cause)}`,
      })
    }

    const [Parser, Domain, Configuration] = yield* Effect.all(
      [
        Effect.tryPromise({
          try: () => {
            return import("@effect/docgen/Parser")
          },
          catch: missingTool,
        }),
        Effect.tryPromise({
          try: () => {
            return import("@effect/docgen/Domain")
          },
          catch: missingTool,
        }),
        Effect.tryPromise({
          try: () => {
            return import("@effect/docgen/Configuration")
          },
          catch: missingTool,
        }),
      ],
      { concurrency: "unbounded" },
    )

    const configuration: ConfigurationShape = {
      projectName: "Stato",
      projectHomepage: "",
      srcLink: "",
      srcDir: root,
      outDir: "",
      theme: "",
      enableSearch: false,
      enforceDescriptions: false,
      enforceExamples: false,
      enforceVersion: false,
      tscExecutable: "",
      runExamples: false,
      exclude: [],
      parseCompilerOptions: {
        strict: true,
        module: "NodeNext",
        moduleResolution: "NodeNext",
        target: "ES2024",
        skipLibCheck: true,
      },
      examplesCompilerOptions: {},
    }

    const layer = Layer.mergeAll(
      Layer.succeed(Configuration.Configuration, configuration),
      Layer.succeed(Domain.Process, {
        cwd: Effect.succeed(root),
        platform: Effect.succeed(process.platform),
        argv: Effect.succeed([]),
        env: Effect.succeed({}),
      }),
    )

    const content = yield* fileSystem.readFileString(source).pipe(Effect.mapError(fail))

    const modules = yield* Parser.parseFiles([new Domain.File(source, content, false)]).pipe(
      Effect.provide(layer),
      Effect.catchCause((cause) => {
        return Effect.fail(fail(Cause.squash(cause)))
      }),
    )

    const markdown = Array.join(Array.map(modules, moduleMarkdown), "\n\n")

    if (/\{@(?:link|linkcode|linkplain)\b/.test(markdown)) {
      return yield* new TypeScriptReferenceError({
        source: selection.source,
        detail:
          "JSDoc inline link tags are not supported yet; use Markdown links to documentation routes.",
      })
    }

    // Headings and links are allocated later from the native Markdown AST, just like authored pages.
    return {
      id: `typescript:${selection.source}`,
      source: selection.source,
      route: selection.route,
      metadata: {
        title: selection.title,
        ...(selection.description === undefined ? {} : { description: selection.description }),
        ...(selection.socialImage === undefined ? {} : { socialImage: selection.socialImage }),
        ...(selection.draft === undefined ? {} : { draft: selection.draft }),
        ...(selection.order === undefined ? {} : { order: selection.order }),
      },
      markdown,
      dependencies: Array.dedupe(
        Array.flatMap(modules, (module) => {
          const program = module.source.sourceFile.getProject().getProgram().compilerObject

          return Array.map(
            Array.filter(program.getSourceFiles(), (file) => {
              return !file.isDeclarationFile && !program.isSourceFileFromExternalLibrary(file)
            }),
            (file): string => {
              return path.resolve(file.fileName)
            },
          )
        }),
      ),
    }
  },
)
