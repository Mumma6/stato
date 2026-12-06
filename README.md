<p align="center">
  <img src="apps/docs/public/stato-mark.svg" width="68" height="68" alt="" />
</p>

<h1 align="center">Stato</h1>

<p align="center"><strong>Documentation that understands Effect.</strong></p>

<p align="center">
  Build a static documentation site for any project with Markdown. If you use Effect, generate linked reference pages from your existing Schemas, HttpApi contracts and RPC groups.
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

In the [library example](examples/effect-http-api/), raising the minimum reader name length updates the guide’s embedded field table and its OpenAPI download. The next build flags the guide’s checked JSON request for `Al` and points to the field that needs an edit.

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

Once your site works, [connect your Effect app](https://stato-docs.moarte6.workers.dev/guides/document-an-effect-api/). Select your existing contracts in `references.ts`, then point `stato.config.ts` at that file. Stato builds the reference from the definition. Your Markdown guide can link to it by name, and changes to the contract appear on the next build.

- [Schema](https://stato-docs.moarte6.workers.dev/guides/schema-references/) for fields, checks, embeds and interactive validation.
- [HttpApi](https://stato-docs.moarte6.workers.dev/guides/http-api/) and [RPC](https://stato-docs.moarte6.workers.dev/guides/rpc/) for operations, inputs, errors and downloadable contracts.
- [Verified examples](https://stato-docs.moarte6.workers.dev/guides/verified-examples/) for code readers can copy with confidence.

## Package and compatibility

Install `stato-docs` from npm. Its executable is `stato`. A Markdown site needs no Effect imports. Use Effect 4.2.0 for interactive Schema validation, HttpApi and RPC. The optional TypeScript reference and marked-example tools use a different compiler from the starter. [Tested versions](https://stato-docs.moarte6.workers.dev/guides/compatibility/) · [Markdown documentation index](https://stato-docs.moarte6.workers.dev/llms.txt)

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
