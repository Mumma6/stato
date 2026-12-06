// Pin line links to the revision containing these definitions and selections.
const repository = "https://github.com/Mumma6/stato/blob/b8590ad8ee3333aa076cbc48151b98de0f2a2b20"

const sourceLink = (file: string, lines = "") => {
  return { label: file, url: `${repository}/${file}${lines}` }
}

export const effectReferenceSources = (
  definitionFile: string,
  definitionLine: number,
  selectionLine: number,
) => {
  return {
    definition: sourceLink(definitionFile, `#L${definitionLine}`),
    selection: sourceLink("apps/docs/references.ts", `#L${selectionLine}`),
  }
}

export const greetingReferenceSources = {
  definition: sourceLink("apps/docs/fixtures/greeting.ts"),
  selection: sourceLink("apps/docs/stato.config.ts", "#L46-L52"),
}
