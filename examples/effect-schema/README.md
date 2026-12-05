# Document an Effect Schema

This example documents project settings from one Effect Schema. Stato generates a reference page, embeds the same fields in a Markdown guide and lets readers validate sample settings with the original decoder.

- [project-settings.ts](definitions/project-settings.ts) defines the fields, annotations and validation rules.
- [references.ts](references.ts) selects the schema and assigns its reference route.
- [schema-explorers.ts](schema-explorers.ts) registers browser validation for that schema.
- [content/index.md](content/index.md) links to the reference and embeds the explorer.

To use the example locally, copy the folder outside this checkout and run `npm install` followed by `npm run dev`. The [Schema guide](https://stato-docs.moarte6.workers.dev/guides/schema-references/) explains each option.
