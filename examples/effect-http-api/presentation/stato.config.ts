import type { StatoConfig } from "stato-docs"

export default {
  site: {
    title: "Linden Library",
    logo: "/library-mark.png",
    projectLink: {
      label: "Example source",
      url: "https://github.com/Mumma6/stato/tree/main/examples/effect-http-api",
    },
    footer: "Linden Library · Developer handbook",
  },
  components: "presentation/components.ts",
  styles: ["presentation/library.css"],
  themePicker: true,
  aliases: {
    "/api/books/": "@ref/http-api:CatalogApi",
    "/library-cards/": "/register/",
  },
  schemaExplorer: "schema-explorers.ts",
  references: "references.ts",
} satisfies StatoConfig
