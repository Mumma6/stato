// Pin line links to the revision containing these definitions and selections.
const repository = "https://github.com/Mumma6/stato/blob/d42c95d69ab85336ec92b700dd1270ef679b393d"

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
  selection: sourceLink("apps/docs/stato.config.ts", "#L47-L54"),
}
