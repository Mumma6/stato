import { Array, Option } from "effect"
import type { Html, Markdown } from "effect/ui/html"
import type { CodeHighlight } from "./ContentModels.js"
import { CopyCode } from "./CopyCode.js"

export const CodeBlockView = <Message>(
  html: Html.H<Message>,
  block: Markdown.CodeBlock,
  highlights: ReadonlyArray<CodeHighlight>,
  interactive: boolean,
  key: string,
) => {
  const language = Option.getOrElse(block.language, () => {
    return "text"
  })
  const highlight = Array.findFirst(highlights, (highlight) => {
    return highlight.value === block.value && highlight.language === language
  })

  return html.div.class("stato-code-block").children(
    html.div
      .class("stato-code-header")
      .children(
        html.span(language),
        interactive
          ? CopyCode(html, { key, props: { value: block.value } })
          : html.div.attr("data-stato-copy", block.value),
      ),
    html.pre
      .attrs({ tabindex: "0", role: "group", "aria-label": `${language} code example` })
      .children(
        html.code.attr("data-language", language).children(
          Option.match(highlight, {
            onNone: () => {
              return [block.value]
            },
            onSome: (highlight) => {
              return Array.flatMap(highlight.lines, (line, index) => {
                return [
                  ...(index === 0 ? [] : ["\n"]),
                  ...Array.map(line, (token) => {
                    return html.span.attr("style", `color: ${token.color}`).children(token.content)
                  }),
                ]
              })
            },
          }),
        ),
      ),
  )
}
