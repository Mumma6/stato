import { CodeHighlight, CodeToken, codeBlocks } from "@stato/ui"
import { Array, Context, Data, Effect, Layer, Option, Record } from "effect"
import type { Markdown } from "effect/ui/html"
import {
  type BundledLanguage,
  createCssVariablesTheme,
  createHighlighter,
  createJavaScriptRegexEngine,
} from "shiki"

export class HighlightFailure extends Data.TaggedError("HighlightFailure")<{
  readonly cause: unknown
}> {}

const languages: Readonly<Record<string, BundledLanguage>> = {
  ts: "typescript",
  typescript: "typescript",
  js: "javascript",
  javascript: "javascript",
  json: "json",
  sh: "bash",
  shell: "bash",
  bash: "bash",
  css: "css",
  html: "html",
  md: "markdown",
  markdown: "markdown",
  yaml: "yaml",
  yml: "yaml",
}

/** Shiki stays in the build integration; UI receives portable CSS-variable tokens. */
export class CodeHighlighter extends Context.Service<
  CodeHighlighter,
  {
    readonly highlight: (
      document: Markdown.Document,
    ) => Effect.Effect<ReadonlyArray<CodeHighlight>, HighlightFailure>
  }
>()("@stato/vite/CodeHighlighter") {
  static readonly layer = Layer.effect(
    CodeHighlighter,
    Effect.gen(function* () {
      const highlighter = yield* Effect.acquireRelease(
        Effect.tryPromise({
          try: () => {
            return createHighlighter({
              themes: [
                createCssVariablesTheme({
                  name: "stato",
                  variablePrefix: "--stato-code-",
                  fontStyle: false,
                }),
              ],
              langs: Array.dedupe(Record.values(languages)),
              engine: createJavaScriptRegexEngine(),
            })
          },
          catch: (cause) => {
            return new HighlightFailure({ cause })
          },
        }),
        (highlighter) => {
          return Effect.sync(() => {
            highlighter.dispose()
          })
        },
      )

      const highlight = Effect.fn("CodeHighlighter.highlight")(function* (
        document: Markdown.Document,
      ) {
        return yield* Effect.try({
          try: () => {
            return Array.map(
              Array.dedupeWith(codeBlocks(document.blocks), (left, right) => {
                return (
                  left.value === right.value &&
                  Option.getOrUndefined(left.language) === Option.getOrUndefined(right.language)
                )
              }),
              (block) => {
                const language = Option.getOrElse(block.language, () => {
                  return "text"
                })
                const tokens = highlighter.codeToTokens(block.value, {
                  lang: languages[language] ?? "text",
                  theme: "stato",
                })

                return new CodeHighlight({
                  value: block.value,
                  language,
                  lines: Array.map(tokens.tokens, (line) => {
                    return Array.map(line, (token) => {
                      return new CodeToken({
                        content: token.content,
                        color: token.color ?? "var(--stato-code-foreground)",
                      })
                    })
                  }),
                })
              },
            )
          },
          catch: (cause) => {
            return new HighlightFailure({ cause })
          },
        })
      })

      return CodeHighlighter.of({ highlight })
    }),
  )
}
