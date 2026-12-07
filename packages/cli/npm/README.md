# Stato

**Documentation that understands Effect.** Build a static site from Markdown for any project. For an Effect application, select the Schemas, HttpApi contracts and RPC groups your code already uses. Each build updates their reference pages alongside your guides.

## Start a new site

Use Node.js 24.15 or later in the 24.x series, or Node.js 26 or later.

```sh
npx stato-docs@latest init my-docs
cd my-docs
npm install
npm run dev
```

Open the URL printed in your terminal. Edit `content/index.md` to update the page and `stato.config.ts` to set the site title. Run `npm run build` to write the static site to `dist/`. Follow the [getting started guide](https://stato-docs.moarte6.workers.dev/guides/getting-started/).

## Add Stato to an existing project

```sh
npm install -D stato-docs
```

The installed command is `stato`. Use `npm exec -- stato --help` to see its commands, or follow the [existing project walkthrough](https://stato-docs.moarte6.workers.dev/guides/document-an-effect-api/#give-the-docs-their-own-directory).

## Generate references from Effect

An endpoint can change faster than the guide that explains it. Select the HttpApi you already use and Stato rebuilds the operation page and its OpenAPI download together. A guide can link straight to the operation.

Select your definitions in a module such as `references.ts`. Import its `References` type from `stato-docs/references` and point `stato.config.ts` at the module. You can import the `StatoConfig` type from `stato-docs`. The [Effect integration guide](https://stato-docs.moarte6.workers.dev/guides/effect-references/) covers setup, supported definitions and optional browser interactions.

For a project outside the Effect ecosystem, you can also [import a local OpenAPI 3.1.0 contract](https://stato-docs.moarte6.workers.dev/guides/http-api/#publish-a-local-openapi-contract).

[Try a contract change](https://stato-docs.moarte6.workers.dev/guides/change-an-api-contract/) · [Toolchain compatibility](https://stato-docs.moarte6.workers.dev/guides/compatibility/) · [Markdown index](https://stato-docs.moarte6.workers.dev/llms.txt)

[Documentation](https://stato-docs.moarte6.workers.dev/) · [GitHub](https://github.com/Mumma6/stato) · [Examples](https://github.com/Mumma6/stato/tree/main/examples) · [MIT License](https://github.com/Mumma6/stato/blob/main/LICENSE)
