import { Array } from "effect"

export interface MigrationIssue {
  readonly code: string
  readonly source: string
  readonly line?: number
  readonly detail: string
}

const inlineCode = /(?<![`\\])(`+)(?!`).*?(?<!`)\1(?!`)/gu
const mdxModule =
  /^ {0,3}(?:import\s+(?:["'{]|\*\s+as\b|[\w$]+(?:\s+from\s+|\s*,))|export\s+(?:[{*]|default\s+|(?:const|let|var|class|(?:async\s+)?function)\s+[\w$]))/u

export const reviewMarkdown = (source: string, text: string) => {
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
