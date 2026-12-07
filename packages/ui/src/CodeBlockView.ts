import type { CopyMessages } from "@stato/core"
import { Array, HashMap, Option, Result } from "effect"
import type { Html, Markdown } from "effect/ui/html"
import { codeLineAnnotations } from "./CodeLineAnnotations.js"
import type { CodeHighlight } from "./ContentModels.js"
import { CopyCode } from "./CopyCode.js"

export const CodeBlockView = <Message>(
  html: Html.H<Message>,
  block: Markdown.CodeBlock,
  highlights: ReadonlyArray<CodeHighlight>,
  interactive: boolean,
  key: string,
  copyLabels?: Partial<CopyMessages>,
) => {
  const language = Option.getOrElse(block.language, () => {
    return "text"
  })
  const highlight = Array.findFirst(highlights, (highlight) => {
    return highlight.value === block.value && highlight.language === language
  })

  const sourceLines = Option.getOrUndefined(block.meta)?.match(
    /^stato-source-lines=(\d+):(\d+)(?: |$)/u,
  )
  const annotations = Result.getOrElse(codeLineAnnotations(block), () => {
    return HashMap.empty<number, "+" | "-" | "!">()
  })
  const values = block.value.split(/\r\n|\r|\n/u)
  const copyValue = Array.filter(block.value.split(/(?<=\n)|(?<=\r)(?!\n)/u), (_, index) => {
    return !Option.contains(HashMap.get(annotations, index), "-")
  }).join("")
  const labels = { "+": "Added", "-": "Removed", "!": "Emphasized" }

  return html.div.class("stato-code-block").children(
    html.div.class("stato-code-header").children(
      html.span(language),
      interactive
        ? CopyCode(html, {
            key,
            props: {
              value: copyValue,
              ...(copyLabels === undefined ? {} : { labels: copyLabels }),
            },
          })
        : html.div.attr("data-stato-copy", copyValue),
    ),
    html.pre
      .attrs({
        tabindex: "0",
        role: "group",
        "aria-label": `${language} code example`,
        "data-source-start-line": sourceLines?.[1],
        "data-source-end-line": sourceLines?.[2],
      })
      .children(
        html.code.attr("data-language", language).children(
          Array.flatMap(values, (value, index) => {
            const tokens = Option.getOrUndefined(highlight)?.lines[index]
            const content =
              tokens === undefined
                ? [value]
                : Array.map(tokens, (token) => {
                    return html.span.attr("style", `color: ${token.color}`).children(token.content)
                  })
            const marker = Option.getOrUndefined(HashMap.get(annotations, index))

            return [
              ...(index === 0 ? [] : ["\n"]),
              ...(marker === undefined
                ? content
                : [
                    html.span
                      .attr("data-code-line", labels[marker])
                      .children(
                        html.span
                          .attr("aria-label", labels[marker])
                          .attr("role", "img")
                          .children(`${marker} `),
                        ...content,
                      ),
                  ]),
            ]
          }),
        ),
      ),
  )
}
