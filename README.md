# Stato

**Documentation that understands Effect.**

Write your guides in Markdown. Generate technical references directly from your Effect code. Stato publishes both as one searchable, static site. Start with Markdown alone if that’s all your project needs.

[Get started](https://stato-docs.moarte6.workers.dev/guides/getting-started/) · [Explore a generated API](https://stato-docs.moarte6.workers.dev/reference/users-api/) · [Browse the examples](examples/)

[![An Effect Schema and the reference Stato generates from it, showing the name length rule and allowed roles](apps/docs/media/stato-landing.jpg)](https://stato-docs.moarte6.workers.dev/)

## Start a documentation site

Use Node.js 24.15 or later in the 24.x series, or Node.js 26 or later. From the directory where you want to create your project, run:

```sh
npx stato-docs@latest init my-docs
cd my-docs
npm install
npm run dev
```

Open the local address and edit `content/index.md`. The browser updates as you write. When you’re ready to share the site, run `npm run build` and publish `dist/` to your static host. [Start with pnpm](https://stato-docs.moarte6.workers.dev/guides/getting-started/) · [Bring an existing site](https://stato-docs.moarte6.workers.dev/guides/migrate/)

## From a guide to the contract

Imagine writing a guide to searching a user directory. The guide explains when to search by name. Your application already knows the route, the query parameter and the shape of the result. Its Effect contract includes this endpoint:

```ts
HttpApiEndpoint.get("list", "/users", {
  query: { search: Schema.optionalKey(Schema.String) },
  success: Schema.Array(User),
})
```

Select the API and its `User` Schema in your docs configuration. You can now link to the operation directly from Markdown:

```md
See [List users](@ref/http-api:UsersApi#get-users) for the query and response.
```

On the next build, a change to the query appears in the operation reference and its OpenAPI download. Readers can follow the response to the fields on `User`. Your guide can stay focused on how to use the directory. [Actual contract](apps/docs/fixtures/user-api.ts) · [Generated operation](https://stato-docs.moarte6.workers.dev/reference/users-api/#get-users) · [Connect your own API](https://stato-docs.moarte6.workers.dev/guides/document-an-effect-api/)

## What do you want to document?

| Starting point                                                                                  | What readers get                                                          |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [A Markdown project](https://stato-docs.moarte6.workers.dev/guides/writing/)                    | Guides with navigation, local search and a Markdown version of each page. |
| [An Effect Schema](https://stato-docs.moarte6.workers.dev/guides/schema-references/)            | Fields, validation rules and an optional form that runs your decoder.     |
| [An RPC group](https://stato-docs.moarte6.workers.dev/guides/rpc/)                              | Procedure payloads, results, errors and an OpenRPC download.              |
| [Application settings](https://stato-docs.moarte6.workers.dev/guides/configuration-references/) | A field reference built from the Schema your configuration retains.       |
| [A TypeScript library](https://stato-docs.moarte6.workers.dev/guides/typescript-references/)    | Exported signatures and examples drawn from your public modules.          |

To see what happens when code and docs disagree, raise the minimum name length in the [library example](examples/effect-http-api/). The build identifies the JSON request that still sends a two-character name. Fix the request and rebuild to publish the updated guide, field reference and OpenAPI contract. [Try the contract change](https://stato-docs.moarte6.workers.dev/guides/change-an-api-contract/)

## Packages and compatibility

The npm package is `stato-docs` and its command is `stato`. A Markdown site needs no Effect imports. For Effect integrations, check the supported versions before connecting your application. [npm](https://www.npmjs.com/package/stato-docs) · [Compatibility](https://stato-docs.moarte6.workers.dev/guides/compatibility/) · [Docs index for agents](https://stato-docs.moarte6.workers.dev/llms.txt)

## Contributing

Stato builds its own documentation. With pnpm 10.18.0, run `pnpm install --frozen-lockfile` and `pnpm dev` from the repository root. Edit a page in `apps/docs/content/` to see your change locally. For the project’s conventions and verification commands, read the [contributor instructions](AGENTS.md).

[MIT License](LICENSE)
