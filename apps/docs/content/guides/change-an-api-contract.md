---
title: Change an API contract
description: Change one request rule and find out which parts of your API manual update and which example needs your attention.
---

A library issues reader cards with `POST /readers`. Its guide shows a request for a reader named `Al`. What happens to that guide when the API starts requiring three characters?

[Download the runnable library project](/stato-example-effect-http-api-1.0.0.tgz). Extract the archive and open its `package` directory. With Node 24.15 or a later supported release, run:

```sh
npm install
npm run build
npm run dev
```

## Try the current contract

Open the address printed by Stato and follow **Register a reader**. The guide shows the request and embeds the field reference. Open the Schema form, enter `Al` and choose **Validate input**. The starting contract accepts that name.

## Change one rule

In `definitions/catalog-api.ts`, find `RegisterReader`. Change `Schema.isMinCodePoints(2)` to `Schema.isMinCodePoints(3)` and save. Keep the dev server running. Leave the Markdown as it is.

| Open in the running example       | What to look for                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| The **Register a reader** guide   | The embedded field table shows the new minimum. The example still says `Al`.                                  |
| **Open the field reference**      | The canonical Schema page gives the same rule for `name`.                                                     |
| **Download the OpenAPI contract** | The request body for `POST /readers` references `RegisterReader`. Its `name` property now has `minLength: 3`. |
| The Schema form in the guide      | Enter `Al` again to see the validation error. Enter `Ada` to see a valid request.                             |

The example uses `isMinCodePoints` because OpenAPI measures string length in Unicode code points. For example, `📚` counts as one. Effect’s `isMinLength` measures JavaScript string length, where that emoji counts as two. Use the check that matches your API’s intended rule.

## Catch the stale request before publishing

In a second terminal, run `npm run build`. The guide displays the contents of `requests/register-reader.json`. Before generating the site, the project’s build passes that same file to the endpoint’s Effect Schema using Node’s built-in test runner. The library's own decoder rejects the two-character name. The failure identifies the guide and the rule that changed.

Edit `requests/register-reader.json` and change `"Al"` to `"Ada"`. Rebuild, then run `npm run preview`. Open the guide again. The request readers can copy is the same one that passed the build.

Only the contract and the stale example needed edits. The field table, Schema reference and wire format were generated. You still decide how to explain a change to your readers.

To apply this to your project, [connect your existing Effect API](./document-an-effect-api.md) and [include the source of a code example](./components.md#show-a-source-file).
