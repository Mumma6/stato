import type { StatoConfig } from "@stato/core"
import { greetingReferenceSources } from "./reference-sources.js"

const release = process.env.STATO_DOCS_RELEASE

export default {
  site: {
    title: "Stato",
    url: "https://stato-docs.moarte6.workers.dev",
    socialImage:
      "https://raw.githubusercontent.com/Mumma6/stato/d42c95d69ab85336ec92b700dd1270ef679b393d/apps/docs/media/stato-landing.jpg",
    logo: "/stato-mark.svg",
    release: release
      ? { channel: "release", package: "stato-docs", version: release }
      : { channel: "preview", package: "stato-docs" },
    projectLink: { label: "GitHub", url: "https://github.com/Mumma6/stato" },
  },
  verification: {
    sources: ["content/guides/verified-examples.md", "fixtures/greeting.ts"],
    tsconfig: "tsconfig.json",
    vitestConfig: "vitest.config.ts",
  },
  navigationTitles: {
    "/": "Home",
    "/guides/": "Guides by task",
    "/guides/effect-references/": "How Effect references work",
    "/guides/rpc/": "RPC references",
  },
  navigation: { directoryMetadata: "nav.json", unlisted: "error" },
  entryPoints: [
    { title: "Start a Markdown site", target: "/guides/getting-started/" },
    { title: "How Effect references work", target: "/guides/effect-references/" },
    { title: "Document an Effect API", target: "/guides/document-an-effect-api/" },
    { title: "Document a TypeScript library", target: "/guides/typescript-references/" },
    { title: "Migrate a docs site", target: "/guides/migrate/" },
    { title: "Use a workspace Schema", target: "/guides/workspace-schema/" },
    { title: "Configuration reference", target: "/guides/configuration/" },
    { title: "Resolve links and preserve URLs", target: "/guides/writing/" },
    { title: "Troubleshooting", target: "/guides/troubleshooting/" },
  ],
  declarationCatalog: { package: "stato-docs", ...(release ? { release } : {}) },
  themePicker: true,
  contentDir: "content",
  styles: ["styles/landing.css"],
  references: "references.ts",
  schemaExplorer: "schema-explorers.ts",
  ...(process.env.STATO_LOCAL_HTTP_API_DEMO === "true"
    ? { httpApiExplorer: "http-api-explorers.ts" }
    : {}),
  typescriptReferences: [
    {
      source: "fixtures/greeting.ts",
      referenceSources: greetingReferenceSources,
      title: "Greeting API",
      description: "Signatures and usage examples for the greet and greetEffect exports.",
      route: "/reference/greeting/",
    },
  ],
} satisfies StatoConfig
