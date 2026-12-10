/**
 * Where the URL lives. The browser history writes `window.history`, the memory
 * history is for tests and the server. Each entry has a key so scroll
 * positions can be saved per entry.
 */

export interface Location {
  readonly pathname: string
  readonly search: string
  readonly hash: string
  readonly href: string
  readonly key: string
}

export type HistoryAction = "push" | "replace" | "pop"

export interface History {
  readonly location: () => Location
  readonly push: (href: string) => void
  readonly replace: (href: string) => void
  readonly back: () => void
  readonly listen: (
    listener: (location: Location, action: HistoryAction) => void,
  ) => () => void
  readonly dispose: () => void
}

let keys = 0
const nextKey = () => `entry-${++keys}`

const parseHref = (href: string, key: string): Location => {
  const url = new URL(href, "http://sigil.local")
  return {
    pathname: url.pathname,
    search: url.search,
    hash: url.hash,
    href: `${url.pathname}${url.search}${url.hash}`,
    key,
  }
}

export const memory = (initial = "/"): History => {
  const entries: Array<Location> = [parseHref(initial, nextKey())]
  let index = 0
  const listeners = new Set<
    (location: Location, action: HistoryAction) => void
  >()
  const notify = (action: HistoryAction) => {
    for (const listener of listeners) listener(entries[index]!, action)
  }
  return {
    location: () => entries[index]!,
    push: (href) => {
      entries.splice(index + 1, entries.length, parseHref(href, nextKey()))
      index++
      notify("push")
    },
    replace: (href) => {
      entries[index] = parseHref(href, entries[index]!.key)
      notify("replace")
    },
    back: () => {
      if (index === 0) return
      index--
      notify("pop")
    },
    listen: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispose: () => listeners.clear(),
  }
}

export const browser = (): History => {
  const read = (): Location => {
    const state = window.history.state as { key?: string } | null
    return parseHref(
      `${window.location.pathname}${window.location.search}${window.location.hash}`,
      state?.key ?? "initial",
    )
  }
  const listeners = new Set<
    (location: Location, action: HistoryAction) => void
  >()
  const onPop = () => {
    const location = read()
    for (const listener of listeners) listener(location, "pop")
  }
  window.addEventListener("popstate", onPop)
  if (window.history.state === null)
    window.history.replaceState({ key: "initial" }, "")
  return {
    location: read,
    push: (href) => {
      window.history.pushState({ key: nextKey() }, "", href)
      const location = read()
      for (const listener of listeners) listener(location, "push")
    },
    replace: (href) => {
      const state = window.history.state as { key?: string } | null
      window.history.replaceState({ key: state?.key ?? nextKey() }, "", href)
      const location = read()
      for (const listener of listeners) listener(location, "replace")
    },
    back: () => window.history.back(),
    listen: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispose: () => {
      window.removeEventListener("popstate", onPop)
      listeners.clear()
    },
  }
}
