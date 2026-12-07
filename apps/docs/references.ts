import { PageMetadata, StatoConfig } from "@stato/core"
import type { References } from "@stato/docgen/references"
import { Invite } from "./fixtures/invite.js"
import { CreateUser, NotFound, User, UsersApi } from "./fixtures/user-api.js"
import { ReaderSettings, UsersRpc } from "./fixtures/user-rpc.js"
import { effectReferenceSources } from "./reference-sources.js"

/** Publish the framework schemas and the examples selected for this documentation site. */
export default {
  rpcs: [
    {
      name: "UsersRpc",
      referenceSources: effectReferenceSources("apps/docs/fixtures/user-rpc.ts", 6, 12),
      title: "Users RPC",
      route: "/reference/users-rpc/",
      description: "Payloads, results and errors for user lookups and the user event stream.",
      group: UsersRpc,
      version: "1.0.0",
      guide: "/guides/rpc/",
      order: 7,
    },
  ],
  apis: [
    {
      name: "UsersApi",
      referenceSources: effectReferenceSources("apps/docs/fixtures/user-api.ts", 15, 25),
      title: "Users API",
      route: "/reference/users-api/",
      description: "Request fields, status codes and responses for creating and looking up users.",
      api: UsersApi,
      guide: "/guides/http-api/",
      order: 3,
    },
  ],
  schemas: [
    {
      name: "Invite",
      referenceSources: effectReferenceSources("apps/docs/fixtures/invite.ts", 3, 37),
      title: "Invite",
      description: "Name and role accepted by the invitation form.",
      route: "/reference/invite/",
      schema: Invite,
      guide: "/guides/effect-references/",
    },

    {
      name: "ReaderSettings",
      referenceSources: effectReferenceSources("apps/docs/fixtures/user-rpc.ts", 24, 47),
      title: "Reader settings",
      route: "/reference/reader-settings/",
      schema: ReaderSettings,
      guide: "/guides/configuration-references/",
      order: 8,
    },
    {
      name: "User",
      referenceSources: effectReferenceSources("apps/docs/fixtures/user-schema.ts", 4, 56),
      title: "User",
      route: "/reference/user/",
      schema: User,
      guide: "/guides/document-an-effect-api/",
      order: 4,
    },
    {
      name: "CreateUser",
      referenceSources: effectReferenceSources("apps/docs/fixtures/user-schema.ts", 9, 65),
      title: "CreateUser",
      route: "/reference/create-user/",
      schema: CreateUser,
      guide: "/guides/document-an-effect-api/",
      order: 5,
    },
    {
      name: "UserNotFound",
      referenceSources: effectReferenceSources("apps/docs/fixtures/user-api.ts", 8, 74),
      title: "UserNotFound",
      description: "The declared error returned when a user lookup fails.",
      route: "/reference/user-not-found/",
      schema: NotFound,
      guide: "/guides/document-an-effect-api/",
      order: 6,
    },
    {
      name: "StatoConfig",
      referenceSources: effectReferenceSources("packages/core/src/Config.ts", 87, 84),
      title: "StatoConfig",
      route: "/reference/config/",
      description:
        "Fields accepted in stato.config.ts, including site identity, navigation and reference sources.",
      schema: StatoConfig,
      guide: "/guides/configuration/",
      order: 1,
    },
    {
      name: "PageMetadata",
      referenceSources: effectReferenceSources("packages/core/src/PageMetadata.ts", 23, 95),
      title: "PageMetadata",
      route: "/reference/page-metadata/",
      description:
        "Title, description, order, layout and draft status shared by authored and generated pages.",
      schema: PageMetadata,
      guide: "/guides/writing/",
      order: 2,
    },
  ],
} satisfies References
