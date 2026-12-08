---
title: Document an Effect API
description: Turn an existing HttpApi contract into a reference with linked Schemas and a guide for your API users.
---

To try the maintenance workflow on a ready-made project first, [change a request rule in the library example](./change-an-api-contract.md).

## See the finished result

Open [Create a user](@ref/http-api:UsersApi#post-users). The operation documents the request body and the 201 response from the existing Effect contract. The [CreateUser Schema](@ref/schema:CreateUser) shows which fields callers can send and how they are checked. The API reference also provides [OpenAPI JSON](/reference/users-api/openapi.json).

This walkthrough adds a documentation site to an existing Effect application. The site imports its contract from the app's source tree and has its own dev command and build directory.

## Give the docs their own directory

Run these commands from the app's project root. Use the [compatible Effect version](./effect-references.md#install-reference-support) in the app.

```sh
npm install -D stato-docs
npm pkg set "scripts.docs:dev=stato dev --root docs" \
  "scripts.docs:build=stato build --root docs"
mkdir -p docs/content
```

Stato reads its configuration and content in `docs/`. The rest of the walkthrough uses paths relative to the app's project root.

## Import the contracts your app uses

Find the module that exports your `HttpApi` and the Schemas it uses. You can import those exports directly in your documentation setup. In this example, the server, the reference and the API explorer all use the same definitions.

To follow along in a Node project without an existing API, run `npm install --save-exact effect@4.2.1`, create `src/contracts/` and save these two source files there. Stato uses these exact definitions to build its example reference.

### Request, response and error schemas

`src/contracts/user-schema.ts`

```ts source="fixtures/user-schema.ts"
```

### The HttpApi contract

`src/contracts/user-api.ts`

```ts source="fixtures/user-api.ts"
```

Definition modules run their top-level code when imported. Keep the module that starts your HTTP server and provides its Layers separate. The same contract can be imported by both your server entry point and your docs.

## Select the reference pages

Create `docs/references.ts`. If you already have a selection file, add the entries to its existing arrays.

```ts
import type { References } from "stato-docs/references"
import { CreateUser, NotFound, User, UsersApi } from "../src/contracts/user-api.js"

export default {
  apis: [
    {
      name: "UsersApi",
      title: "Users API",
      route: "/reference/users-api/",
      api: UsersApi,
      guide: "/",
    },
  ],
  schemas: [
    {
      name: "CreateUser",
      title: "Create user",
      route: "/reference/create-user/",
      schema: CreateUser,
    },
    {
      name: "User",
      title: "User",
      route: "/reference/user/",
      schema: User,
    },
    {
      name: "UserNotFound",
      title: "User not found",
      route: "/reference/user-not-found/",
      schema: NotFound,
    },
  ],
} satisfies References
```

The API page includes the contract's wire schemas. Selecting the same named Schemas gives readers dedicated pages for the fields and checks. Stato connects the API's schema components to those pages through the identifiers declared in the definitions.

Create `docs/stato.config.ts` and point it to the selection file. The path resolves from the docs root.

```ts
export default {
  site: { title: "My project" },
  references: "references.ts",
}
```

## Write the guide that explains how to use it

Create `docs/content/index.md`. It becomes the site’s home page and the `guide` target selected above. It gives the API reference a way back to your written instructions.

```md
---
title: Use the Users API
description: Create a reader account and work with the response.
---

## Create an account

Use [Create a user](@ref/http-api:UsersApi#post-users) to create a reader
account. Send a display name and set the role to `reader`.

[Check the request fields](@ref/schema:CreateUser) before sending the
request. Save the returned [user ID](@ref/schema:User) to look up the account later.
```

The `@ref/` links use the selection's `name`. You can change an API or Schema page's route without editing those links. An operation fragment such as `#post-users` must still match a heading on the generated page.

## Check the result

Run `npm run docs:dev` and open the address printed in the terminal. Follow the first link to the generated operation, then open its request body reference. Edit the display name description in the Schema and save. The reference should show the new description after reload.

Automatic navigation includes the new pages. If your site uses explicit groups, add `/` and `@ref/http-api:UsersApi` to a group in [your navigation configuration](./reading.md). The reference pages also appear in search.

Run `npm run docs:build` before publishing. The docs build writes to `docs/dist/`, with OpenAPI at `docs/dist/reference/users-api/openapi.json`. The built guide and reference pages can be served as static files while your API runs separately.

For more detail, see [HttpApi references](./http-api.md), [Schema references and embeds](./schema-references.md) or [select an RPC group](./rpc.md).
