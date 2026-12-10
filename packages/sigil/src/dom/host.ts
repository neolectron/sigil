import type { Effect, Scope } from "effect"
import {
  type Child,
  type Host,
  type HostNode,
  mount,
  mountScoped,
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
const handlers = new WeakMap<Element, Map<string, Handler>>()

const setEvent = (el: Element, type: string, value: unknown): void => {
  let map = handlers.get(el)
  if (map === undefined) {
    map = new Map()
    handlers.set(el, map)
  }
  if (!map.has(type)) el.addEventListener(type, (e) => map.get(type)?.(e))
  if (typeof value === "function") map.set(type, value as Handler)
  else map.delete(type)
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
  setProp,
}

/** Renders into a DOM container under a fresh owner; returns its dispose. */
export const renderSync = (
  child: Child,
  container: Node,
  services?: Parameters<typeof mount>[3],
): (() => void) => mount(domHost, child, n(container), services)

/** Renders into a DOM container for the lifetime of the Scope. */
export const render = <R = never>(
  child: Child,
  container: Node,
): Effect.Effect<void, never, Scope.Scope | R> =>
  mountScoped<R>(domHost, child, n(container))
