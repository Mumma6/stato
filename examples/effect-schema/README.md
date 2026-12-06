# Document an Effect Schema

This example documents project settings from one Effect Schema. Stato generates a reference page, embeds the same fields in a Markdown guide and lets readers validate sample settings with the original decoder.

- [project-settings.ts](definitions/project-settings.ts) defines the fields, annotations and validation rules.
- [references.ts](references.ts) selects the schema and assigns its reference route.
- [schema-explorers.ts](schema-explorers.ts) registers browser validation for that schema.
- [content/index.md](content/index.md) links to the reference and embeds the explorer.

Copy this folder outside the checkout. With Node 24.15 or later in the 24.x series, or Node 26 or later, run `npm install` and `npm run dev` in the copy. Open the printed address, choose **Try this schema** and enter a one-character project name. The decoder requires at least two characters. Run `npm run typecheck` and `npm run build` to check the static site. The [Schema guide](https://stato-docs.moarte6.workers.dev/guides/schema-references/) explains each option.
