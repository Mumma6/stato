import { Array, HashMap, Option, Result } from "effect"

interface Opening {
  readonly name: string
  readonly line: number
}

interface Region {
  readonly startLine: number
  readonly endLine: number
}

interface Scan {
  readonly open: ReadonlyArray<Opening>
  readonly regions: HashMap.HashMap<string, Region>
}

/** Keep line terminators so code copy can reuse the selected bytes as text. */
export const selectCodeRegion = (text: string, name: string) => {
  const lines = text.split(/(?<=\n)|(?<=\r)(?!\n)/u)
  const scanned = Array.reduce<string, Result.Result<Scan, string>>(
    lines,
    Result.succeed<Scan>({ open: [], regions: HashMap.empty() }),
    (result, line, index) => {
      return Result.flatMap(result, (state) => {
        const marker = line.trim()
        const number = index + 1

        if (!/^\/\/\s*#(?:end)?region(?:\s|$)/u.test(marker)) {
          return Result.succeed(state)
        }

        const [, kind, region] =
          marker.match(/^\/\/\s*#(region|endregion)[ \t]+([A-Za-z0-9_-]+)$/u) ?? []

        if (kind === undefined || region === undefined) {
          return Result.fail(
            `Invalid region marker at source line ${number}. Use a named #region or #endregion comment.`,
          )
        }

        if (kind === "region") {
          if (
            HashMap.has(state.regions, region) ||
            Array.some(state.open, (entry) => {
              return entry.name === region
            })
          ) {
            return Result.fail(`Duplicate region "${region}" at source line ${number}.`)
          }

          return Result.succeed({ ...state, open: [...state.open, { name: region, line: number }] })
        }

        const opening = state.open.at(-1)

        if (opening?.name !== region) {
          return Result.fail(
            `Unbalanced closing marker for "${region}" at source line ${number}.` +
              (opening === undefined
                ? ""
                : ` Close "${opening.name}" from source line ${opening.line} first.`),
          )
        }

        return Result.succeed({
          open: state.open.slice(0, -1),
          regions: HashMap.set(state.regions, region, {
            startLine: opening.line + 1,
            endLine: number - 1,
          }),
        })
      })
    },
  )

  return Result.flatMap(scanned, ({ open, regions }) => {
    const unclosed = open.at(-1)

    if (unclosed !== undefined) {
      return Result.fail(`Unclosed region "${unclosed.name}" at source line ${unclosed.line}.`)
    }

    const selected = Option.getOrUndefined(HashMap.get(regions, name))

    if (selected === undefined) {
      return Result.fail(`No region named "${name}".`)
    }

    if (selected.startLine > selected.endLine) {
      return Result.fail(
        `Region "${name}" is empty at source lines ${selected.endLine}–${selected.startLine}.`,
      )
    }

    return Result.succeed({
      ...selected,
      text: lines.slice(selected.startLine - 1, selected.endLine).join(""),
    })
  })
}
