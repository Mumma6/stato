const editable = (target: EventTarget | null) => {
  return (
    target !== null &&
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest("input, textarea, select, [role='textbox']") !== null)
  )
}

type SearchKeystroke = Pick<
  KeyboardEvent,
  | "defaultPrevented"
  | "isComposing"
  | "repeat"
  | "altKey"
  | "shiftKey"
  | "ctrlKey"
  | "metaKey"
  | "key"
  | "target"
>

export const isSearchShortcut = (event: SearchKeystroke) => {
  return (
    !event.defaultPrevented &&
    !event.isComposing &&
    !event.repeat &&
    !event.altKey &&
    !event.shiftKey &&
    (event.ctrlKey || event.metaKey) &&
    event.key.toLowerCase() === "k" &&
    !editable(event.target)
  )
}

export const enableSearchShortcut = (container: Document) => {
  const link = container.querySelector<HTMLAnchorElement>("a[data-stato-search-shortcut]")
  const browser = container.defaultView

  if (link === null || browser === null) {
    return
  }

  link.setAttribute("aria-keyshortcuts", "Control+K Meta+K")
  link.parentElement?.querySelector("kbd.stato-search-shortcut")?.removeAttribute("hidden")
  container.addEventListener("keydown", (event) => {
    if (!isSearchShortcut(event)) {
      return
    }

    event.preventDefault()
    const { pathname, search, hash } = browser.location
    const destination = new URL(link.href)
    destination.searchParams.set("from", `${pathname}${search}${hash}`)
    browser.location.assign(destination.href)
  })
}

export const searchReturnAddress = (current: URL, base: string) => {
  const from = current.searchParams.get("from")

  if (from === null || !from.startsWith("/")) {
    return undefined
  }

  let target: URL

  try {
    target = new URL(from, current.origin)
  } catch {
    return undefined
  }

  const search = `${base}search`

  return target.origin === current.origin &&
    target.pathname.startsWith(base) &&
    target.pathname !== search &&
    target.pathname !== `${search}/`
    ? target
    : undefined
}

export const enableSearchReturn = (container: Document, destination: URL) => {
  const browser = container.defaultView

  if (browser === null) {
    return () => {}
  }

  const input = container.getElementById("documentation-query")
  input?.focus()

  const exit = (event: KeyboardEvent) => {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      event.isComposing ||
      (editable(event.target) && event.target !== input)
    ) {
      return
    }

    event.preventDefault()
    const referredFrom = container.referrer === "" ? undefined : new URL(container.referrer)

    if (
      referredFrom?.origin === destination.origin &&
      referredFrom.pathname === destination.pathname &&
      browser.history.length > 1
    ) {
      browser.history.back()
    } else {
      browser.location.assign(destination.href)
    }
  }

  container.addEventListener("keydown", exit)

  return () => {
    container.removeEventListener("keydown", exit)
  }
}
