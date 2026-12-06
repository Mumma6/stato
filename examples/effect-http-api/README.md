# Change an API contract and see what follows

This library issues reader cards and lists books. Its [Effect contracts](definitions/catalog-api.ts) are the source for the field reference, the guide and the downloadable OpenAPI file. Copy the example outside the checkout and use Node 24.15 or later in the 24.x series, or Node 26 or later. Run these commands in the copy.

```sh
npm install
npm run build
npm run dev
```

Open the printed address and follow **Register a reader**. The guide contains the exact request checked by the build. Open **Try this schema** and validate the name `Al` yourself.

1. In `definitions/catalog-api.ts`, change `Schema.isMinCodePoints(2)` to `Schema.isMinCodePoints(3)` and save. Leave the guide untouched.
2. On `/register/`, the embedded fields now require three characters. Follow **Open the field reference** for the same rule. In the OpenAPI download, follow the request body for `POST /readers` to `components.schemas.RegisterReader.properties.name.minLength`.
3. Try `Al` in the form again. The original decoder rejects it. In another terminal run `npm run build`. The JSON request displayed in `content/register.md` fails for the same reason, before site generation.
4. In `requests/register-reader.json` change `"Al"` to `"Ada"`. Run `npm run build` again, then `npm run preview` to read the corrected static site.

Run `npm run check` to validate the site without writing build output. The JSON fence in `content/register.md` names both the file to display and the selected Schema to check. Stato checks that same file with the endpoint's Effect decoder during both check and build. The library service can stay offline.

The [reference selection](references.ts) chooses the published pages. The [browser entry](schema-explorers.ts) opts the registration Schema into interactive validation. The [catalog guide](content/index.md) also demonstrates a query parameter, success response and declared service error.

## Give the library its own manual

Copy [the library configuration](presentation/stato.config.ts) over `stato.config.ts` in your copy of this project. The library version uses a bookplate logo, a link to the project, a custom footer and a light/dark palette supplied through public CSS tokens.

Build and preview it. Open `/api/books/#post-readers` from an old bookmark. With JavaScript enabled, the address changes to the current operation. Disable JavaScript and reload the old bookmark to read the same operation. A client fetching `/api/books/openapi.json` gets the current contract at its old URL. The search directory lists the API once.

Copy [the borrowing guide](presentation/borrowing.md) into `content/borrowing.md` and open **Borrowing periods**. A reader can check when a book is due, whether a magazine can be renewed, and follow the link to get a card. Both entries use [one component](presentation/components.ts). Change the book period in [the lending policy](presentation/loan-policy.ts) and save. The guide and its search entry update from the same source. The complete policy is readable with JavaScript disabled.
