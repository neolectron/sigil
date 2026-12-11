import { Context, type Effect, type Scope } from "effect"
import { mount, runtimeUnsafe } from "../render/scoped.ts"
import {
  type Child,
  type Host,
  type HostNode,
  mountUnsafe,
  type ServicesOf,
} from "../render/view.ts"

const svgTags = new Set([
  "svg",
  "path",
  "circle",
  "rect",
  "line",
  "polyline",
  "polygon",
  "g",
  "text",
])
const booleanAttributes = new Set([
  "disabled",
  "hidden",
  "checked",
  "readonly",
  "required",
  "open",
  "selected",
  "multiple",
  "autofocus",
  "inert",
])
const propertyKeys = new Set(["value", "checked", "selected", "indeterminate"])

type Handler = (event: Event) => void

/**
 * One listener function shared by every element: it reads the handler from a
 * property on the element, so swapping a handler (a machine part changing)
 * never re-adds a listener, and an element costs no Map and no closure.
 */
function dispatch(this: Element, event: Event): void {
  ;(this as unknown as Record<string, Handler | undefined>)[
    `$$${event.type}`
  ]?.(event)
}

const setEvent = (el: Element, type: string, value: unknown): void => {
  const slot = el as unknown as Record<string, unknown>
  const key = `$$${type}`
  if (!(key in slot)) el.addEventListener(type, dispatch)
  slot[key] = typeof value === "function" ? value : undefined
}

const setProp = (node: HostNode, key: string, value: unknown): void => {
  const el = node as unknown as HTMLElement
  if (key.startsWith("on") && key.length > 2) {
    setEvent(el, key.slice(2).toLowerCase(), value)
    return
  }
  if (key === "class" || key === "className") {
    el.setAttribute(
      "class",
      value === undefined || value === null ? "" : String(value),
    )
    return
  }
  if (key === "style" && typeof value === "object" && value !== null) {
    for (const [name, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined || v === null) el.style.removeProperty(name)
      else el.style.setProperty(name, String(v))
    }
    return
  }
  const name = key === "htmlFor" ? "for" : key
  if (propertyKeys.has(name)) {
    ;(el as unknown as Record<string, unknown>)[name] = value
    return
  }
  if (value === undefined || value === null || value === false) {
    el.removeAttribute(name)
  } else if (value === true || booleanAttributes.has(name)) {
    el.setAttribute(name, "")
  } else {
    el.setAttribute(name, String(value))
  }
}

const n = (node: Node): HostNode => node as unknown as HostNode
const d = (node: HostNode): Node => node as unknown as Node

/** The browser host: real DOM nodes, comment markers, delegated per element. */
export const domHost: Host = {
  createElement: (tag) =>
    n(
      svgTags.has(tag)
        ? document.createElementNS("http://www.w3.org/2000/svg", tag)
        : document.createElement(tag),
    ),
  createText: (text) => n(document.createTextNode(text)),
  isText: (node) => d(node).nodeType === 3,
  setText: (node, text) => {
    d(node).textContent = text
  },
  createMarker: (label) => n(document.createComment(label)),
  createFragment: () => n(document.createDocumentFragment()),
  parent: (node) => {
    const parent = d(node).parentNode
    return parent === null ? null : n(parent)
  },
  next: (node) => {
    const next = d(node).nextSibling
    return next === null ? null : n(next)
  },
  insert: (parent, node, before) => {
    d(parent).insertBefore(d(node), before === null ? null : d(before))
  },
  remove: (node) => {
    d(node).parentNode?.removeChild(d(node))
  },
  clearBetween: (start, end) => {
    if (d(start).nextSibling === d(end)) return
    const range = document.createRange()
    range.setStartAfter(d(start))
    range.setEndBefore(d(end))
    range.deleteContents()
  },
  setProp,
}

/**
 * Renders into a DOM container under a fresh owner, outside Effect; returns
 * its dispose. Only for views that need no services: a view whose components
 * have Effect bodies needs `render`.
 */
export const renderUnsafe = <C extends Child>(
  child: C &
    ([Exclude<ServicesOf<C>, Scope.Scope>] extends [never]
      ? unknown
      : {
          readonly "needs `render` (a scoped Effect) to provide": Exclude<
            ServicesOf<C>,
            Scope.Scope
          >
        }),
  container: Node,
): (() => void) =>
  mountUnsafe(domHost, child, n(container), runtimeUnsafe(Context.empty()))

/** Renders into a DOM container for the lifetime of the Scope; requires the view's services. */
export const render = <C extends Child>(
  child: C,
  container: Node,
): Effect.Effect<void, never, Scope.Scope | ServicesOf<C>> =>
  mount(domHost, child, n(container))
