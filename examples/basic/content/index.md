---
title: A Markdown handbook
description: See how one folder of Markdown becomes a site with links, navigation and downloads.
---

## Start with the content

This home page comes from `content/index.md`. The title above also appears in the sidebar. Follow [Your first guide](./guide/) to add a page to your own copy.

### Give a page an address {#one-file-a-complete-page}

Save the following as `content/install.md`. The file path gives the page its address, `/install/`. The title between the two lines of dashes gives it a name in navigation.

```markdown
---
title: Install the handbook
---

## Preview the site

Run `npm run dev` in the generated project and open the local address.
```

## Read the built site {#designed-for-reading}

Open [Writing pages](./guide/writing.md) and follow its sample download. Both the page and the file work on a static host. Readers can navigate between the pages with JavaScript disabled.
