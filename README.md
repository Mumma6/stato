<p align="center">
  <img src="apps/docs/public/stato-mark.svg" width="68" height="68" alt="" />
</p>

<h1 align="center">Stato</h1>

<p align="center"><strong>A documentation framework for the Effect ecosystem.</strong></p>

<p align="center">
  Write guides in Markdown and generate reference pages from the Effect definitions your app already uses.
  Publish both in one static site with shared navigation and a page directory.
</p>

<p align="center">
  <a href="https://stato-docs.moarte6.workers.dev/">Documentation</a>
  ·
  <a href="https://stato-docs.moarte6.workers.dev/guides/getting-started/">Get started</a>
  ·
  <a href="https://stato-docs.moarte6.workers.dev/guides/effect-references/">Effect references</a>
  ·
  <a href="examples">Examples</a>
  ·
  <a href="https://www.npmjs.com/package/stato-docs">npm</a>
</p>

![Stato’s homepage showing how an API contract change affects a reader registration request](apps/docs/media/stato-landing.jpg)

- **Start with Markdown.** Add pages to your repo and get file-based routes, checked links, syntax highlighting and a default theme.
- **Keep references tied to your code.** Generate linked pages from Effect Schema, HttpApi and RPC definitions. Each build picks up changes to the definitions you selected.
- **Give readers something to try.** Embed a Schema, let readers validate input or add a request example for a test endpoint. The docs themselves are portable static HTML.

## Quick start

With Node.js 24.15+ (24.x) or 26+ and npm, run the following in the directory where you want to create your site:

```sh
npx stato-docs@latest init my-docs
cd my-docs
npm install
npm run dev
```

Open the local address printed in the terminal. You should see **Welcome**. In the generated `my-docs/content/index.md`, change `title: Welcome` to `title: My handbook` and save. The page heading and navigation update in the browser.

Stop the server with Ctrl+C and run `npm run build` inside `my-docs` to generate the static site in `dist/`. The [getting started guide](https://stato-docs.moarte6.workers.dev/guides/getting-started/) includes pnpm commands and shows how to add a second page.

See [Migrate an existing docs site](apps/docs/content/guides/migrate.md) for an existing site, or [Use an existing workspace Schema](apps/docs/content/guides/workspace-schema.md) to publish from your current application package.

## Document your Effect app

[Try changing a real API contract](examples/effect-http-api/). Tighten a reader name from two characters to three. Watch the guide and OpenAPI update, then build to find the documented request that became invalid.

Once your site works, [connect your Effect app](https://stato-docs.moarte6.workers.dev/guides/document-an-effect-api/). Select your existing contracts in `references.ts`, then point `stato.config.ts` at that file. Stato builds the reference from the definition. Your Markdown guide can link to it by name, and changes to the contract appear on the next build.

- [Schema](https://stato-docs.moarte6.workers.dev/guides/schema-references/) for fields, checks, embeds and interactive validation.
- [HttpApi](https://stato-docs.moarte6.workers.dev/guides/http-api/) and [RPC](https://stato-docs.moarte6.workers.dev/guides/rpc/) for operations, inputs, errors and downloadable contracts.
- [Verified examples](https://stato-docs.moarte6.workers.dev/guides/verified-examples/) for code readers can copy with confidence.

## Examples

- [Markdown site](examples/basic) for pages, navigation and static assets.
- [Effect Schema](examples/effect-schema) for a generated reference and browser validation.
- [Effect HttpApi](examples/effect-http-api) for an API contract, linked schemas and an OpenAPI download.

## Develop Stato

From the repository root with pnpm 10.18.0:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Stato builds its own docs. Edit [the guides](apps/docs/content/guides/) and see the result in the browser. Before contributing, run `pnpm build`, `pnpm typecheck`, `pnpm check` and `pnpm test`. See [repository conventions](AGENTS.md) and the [docs workspace guide](apps/docs/README.md).

[MIT License](LICENSE)
