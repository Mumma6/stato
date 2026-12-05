# Document an Effect HttpApi contract

This example documents a catalog endpoint from an Effect HttpApi contract. Stato shows the query parameter, success response and declared error on one operation page and exports the OpenAPI contract beside it.

- [catalog-api.ts](definitions/catalog-api.ts) defines the endpoint and the schemas it uses.
- [references.ts](references.ts) selects the API, response and error for linked references.
- [stato.config.ts](stato.config.ts) loads the selected contracts.
- [content/index.md](content/index.md) is a guide with links to the operation, error and OpenAPI download.

To use the example locally, copy the folder outside this checkout and run `npm install` followed by `npm run dev`. The [HttpApi guide](https://stato-docs.moarte6.workers.dev/guides/http-api/) explains how to add your own contract.
