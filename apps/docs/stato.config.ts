import type { StatoConfig } from "@stato/core"

export default {
  site: {
    title: "Stato",
    url: "https://stato-docs.moarte6.workers.dev",
    logo: "/stato-mark.svg",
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
  navigation: [
    {
      title: "Get started",
      pages: [
        "/",
        "/guides/change-an-api-contract/",
        "/guides/getting-started/",
        "/guides/",
        "/guides/features/",
      ],
    },
    {
      title: "Write and organize",
      pages: ["/guides/writing/", "/guides/components/", "/guides/reading/"],
    },
    {
      title: "Configure and publish",
      pages: [
        "/guides/configuration/",
        "/guides/customization/",
        "/guides/publishing/",
        "/guides/cli/",
        "/guides/troubleshooting/",
      ],
    },
    {
      title: "Effect integrations",
      pages: [
        "/guides/effect-references/",
        "/guides/document-an-effect-api/",
        "/guides/schema-references/",
        "/guides/http-api/",
        "/guides/rpc/",
        "/guides/verified-examples/",
      ],
    },
    {
      title: "Generated references",
      pages: [
        "@ref/schema:StatoConfig",
        "@ref/schema:PageMetadata",
        "@ref/schema:Invite",
        "@ref/http-api:UsersApi",
        "@ref/schema:User",
        "@ref/schema:CreateUser",
        "@ref/schema:UserNotFound",
        "@ref/rpc:UsersRpc",
        "@ref/schema:ReaderSettings",
        "/reference/greeting/",
      ],
    },
  ],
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
