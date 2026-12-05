import { PageMetadata, StatoConfig } from "@stato/core"
import type { References } from "@stato/docgen/references"
import { Invite } from "./fixtures/invite.js"
import { CreateUser, NotFound, User, UsersApi } from "./fixtures/user-api.js"
import { ReaderSettings, UsersRpc } from "./fixtures/user-rpc.js"

/** References are derived from Stato's actual public definitions. */
export default {
  rpcs: [
    {
      name: "UsersRpc",
      title: "Users RPC",
      route: "/reference/users-rpc/",
      group: UsersRpc,
      version: "1.0.0",
      guide: "/guides/rpc/",
      order: 7,
    },
  ],
  apis: [
    {
      name: "UsersApi",
      title: "Users API",
      route: "/reference/users-api/",
      api: UsersApi,
      guide: "/guides/http-api/",
      order: 3,
    },
  ],
  schemas: [
    { name: "Invite", title: "Invite", route: "/reference/invite/", schema: Invite },

    {
      name: "ReaderSettings",
      title: "Reader settings",
      route: "/reference/reader-settings/",
      schema: ReaderSettings,
      guide: "/guides/rpc/",
      order: 8,
    },
    { name: "User", title: "User", route: "/reference/user/", schema: User, order: 4 },
    {
      name: "CreateUser",
      title: "CreateUser",
      route: "/reference/create-user/",
      schema: CreateUser,
      order: 5,
    },
    {
      name: "UserNotFound",
      title: "UserNotFound",
      route: "/reference/user-not-found/",
      schema: NotFound,
      order: 6,
    },
    {
      name: "StatoConfig",
      title: "StatoConfig",
      route: "/reference/config/",
      description: "The source of truth for stato.config.ts, read directly from core.",
      schema: StatoConfig,
      guide: "/guides/configuration/",
      order: 1,
    },
    {
      name: "PageMetadata",
      title: "PageMetadata",
      route: "/reference/page-metadata/",
      description: "Validated page metadata used by authored and generated documents.",
      schema: PageMetadata,
      guide: "/guides/writing/",
      order: 2,
    },
  ],
} satisfies References
