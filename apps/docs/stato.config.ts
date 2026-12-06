import type { StatoConfig } from "@stato/core"

const release = process.env.STATO_DOCS_RELEASE
const pages = process.env.STATO_DOCS_PAGES === "true"

export default {
  site: {
    title: "Stato",
    url: pages ? "https://mumma6.github.io" : "https://stato-docs.moarte6.workers.dev",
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
    "/guides/document-an-effect-api/": "Use your app’s contracts",
    "/guides/effect-references/": "Set up Effect references",
    "/guides/rpc/": "RPC references",
  },
  navigation: { directoryMetadata: "nav.json", unlisted: "error" },
  entryPoints: [
    { title: "Start a Markdown site", target: "/guides/getting-started/" },
    { title: "Migrate a docs site", target: "/guides/migrate/" },
    { title: "Use a workspace Schema", target: "/guides/workspace-schema/" },
    { title: "Configuration reference", target: "/guides/configuration/" },
    { title: "Resolve links and preserve URLs", target: "/guides/writing/" },
    { title: "Troubleshooting", target: "/guides/troubleshooting/" },
  ],
  base: pages ? "/stato/" : "/",
  themePicker: true,
  contentDir: "content",
  styles: ["styles/landing.css"],
  references: "references.ts",
  schemaExplorer: "schema-explorers.ts",
  ...(process.env.STATO_LOCAL_HTTP_API_DEMO === "true"
    ? { httpApiExplorer: "http-api-explorers.ts" }
    : {}),
  typescriptReferences: [
    { source: "fixtures/greeting.ts", title: "Greeting API", route: "/reference/greeting/" },
  ],
} satisfies StatoConfig
