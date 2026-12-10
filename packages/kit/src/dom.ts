import { Effect } from "effect"

/** Listens on `target` for as long as the calling fiber (a state's effect) runs. */
export const listen = <K extends keyof DocumentEventMap>(
  target: Document,
  type: K,
  handler: (event: DocumentEventMap[K]) => void,
  options?: AddEventListenerOptions,
): Effect.Effect<void> =>
  Effect.callback<void>(() => {
    target.addEventListener(type, handler, options)
    return Effect.sync(() => target.removeEventListener(type, handler, options))
  })

const focusable =
  "a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex='-1'])"

export const focusFirst = (container: HTMLElement | null): void => {
  const first = container?.querySelector<HTMLElement>(focusable) ?? container
  first?.focus()
}

/** Keeps Tab and Shift+Tab inside `container` while the effect runs. */
export const trapFocus = (
  container: () => HTMLElement | null,
): Effect.Effect<void> =>
  listen(document, "keydown", (event) => {
    const root = container()
    if (event.key !== "Tab" || root === null) return
    const items = Array.from(root.querySelectorAll<HTMLElement>(focusable))
    if (items.length === 0) return
    const first = items[0]!
    const last = items[items.length - 1]!
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  })
