import { Context, Effect, type Scope } from "effect"
import {
  type Accessor,
  computed,
  onCleanup,
  provideContext,
  root,
  untrack,
  watch,
} from "../signal/core.ts"
import { ServicesKey } from "../signal/effect.ts"

const ViewTag: unique symbol = Symbol.for("sigil/View")

/**
 * A lazily built piece of DOM. JSX returns Views, so nothing is created until
 * the View is inserted, and it is created under the owner that inserts it.
 */
export interface View {
  readonly [ViewTag]: true
  (): Node | ReadonlyArray<Node>
}

export type Child =
  | View
  | Node
  | string
  | number
  | boolean
  | null
  | undefined
  | Accessor<Child>
  | ReadonlyArray<Child>

export const view = (build: () => Node | ReadonlyArray<Node>): View => {
  const v = build as View & { [ViewTag]: true }
  v[ViewTag] = true
  return v
}

export const isView = (u: unknown): u is View =>
  typeof u === "function" && (u as Partial<View>)[ViewTag] === true

/** Builds every node of `child`, in order. Accessors become reactive regions. */
export const nodes = (child: Child, out: Array<Node> = []): Array<Node> => {
  if (child === null || child === undefined || typeof child === "boolean")
    return out
  if (typeof child === "string" || typeof child === "number") {
    out.push(document.createTextNode(String(child)))
  } else if (Array.isArray(child)) {
    for (const c of child as ReadonlyArray<Child>) nodes(c, out)
  } else if (isView(child)) {
    const built = child()
    if (Array.isArray(built)) out.push(...(built as ReadonlyArray<Node>))
    else out.push(built as Node)
  } else if (typeof child === "function") {
    region(child as Accessor<Child>, out)
  } else {
    out.push(child as Node)
  }
  return out
}

/** Removes every node strictly between `start` and `end`. */
const clearBetween = (start: Node, end: Node): void => {
  const parent = end.parentNode
  if (parent === null) return
  while (start.nextSibling !== null && start.nextSibling !== end)
    parent.removeChild(start.nextSibling)
}

/** The nodes from `start` to `end`, both included, as they are in the DOM now. */
const range = (start: Node, end: Node): Array<Node> => {
  const out: Array<Node> = []
  for (let node: Node | null = start; node !== null; node = node.nextSibling) {
    out.push(node)
    if (node === end) break
  }
  return out
}

/**
 * A reactive region between two comment markers. The markers start in a
 * fragment, so the region can update before it is attached, and updates
 * replace whatever is between the markers now, including nodes a nested
 * region inserted later. A text value updates the existing text node.
 */
const region = (accessor: Accessor<Child>, out: Array<Node>): void => {
  const start = document.createComment("")
  const end = document.createComment("")
  const fragment = document.createDocumentFragment()
  fragment.append(start, end)
  watch(() => {
    const value = accessor()
    const only = start.nextSibling
    if (
      (typeof value === "string" || typeof value === "number") &&
      only !== null &&
      only !== end &&
      only.nextSibling === end &&
      only.nodeType === 3
    ) {
      only.textContent = String(value)
      return
    }
    const next = untrack(() => nodes(value))
    clearBetween(start, end)
    const parent = end.parentNode!
    for (const node of next) parent.insertBefore(node, end)
  })
  out.push(...range(start, end))
}

export const append = (parent: Node, child: Child): void => {
  for (const node of nodes(child)) parent.appendChild(node)
}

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

interface Listeners {
  handlers: Map<string, Handler>
}

const setProp = (
  el: HTMLElement,
  listeners: Listeners,
  key: string,
  value: unknown,
): void => {
  if (key.startsWith("on") && key.length > 2) {
    const type = key.slice(2).toLowerCase()
    if (!listeners.handlers.has(type)) {
      el.addEventListener(type, (event) =>
        listeners.handlers.get(type)?.(event),
      )
    }
    if (typeof value === "function")
      listeners.handlers.set(type, value as Handler)
    else listeners.handlers.delete(type)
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
  if (key === "htmlFor") key = "for"
  if (propertyKeys.has(key)) {
    ;(el as unknown as Record<string, unknown>)[key] = value
    return
  }
  if (value === undefined || value === null || value === false) {
    el.removeAttribute(key)
  } else if (value === true || booleanAttributes.has(key)) {
    el.setAttribute(key, "")
  } else {
    el.setAttribute(key, String(value))
  }
}

export type Props = Record<string, unknown>

/** Applies one prop bag; a function value for a non-event key is reactive. */
const applyProps = (
  el: HTMLElement,
  listeners: Listeners,
  props: Props,
): void => {
  for (const key in props) {
    if (key === "children" || key === "ref" || key === "bind") continue
    const value = props[key]
    if (typeof value === "function" && !key.startsWith("on")) {
      watch(() => setProp(el, listeners, key, (value as Accessor<unknown>)()))
    } else {
      setProp(el, listeners, key, value)
    }
  }
}

/**
 * Applies a reactive prop bag, such as a machine's `connect` output. Keys that
 * disappear are removed, and event handlers are swapped in place.
 */
const applyBind = (
  el: HTMLElement,
  listeners: Listeners,
  bag: Accessor<Props>,
): void => {
  let previous: Props = {}
  watch(() => {
    const next = bag()
    for (const key in previous) {
      if (!(key in next)) setProp(el, listeners, key, undefined)
    }
    for (const key in next) {
      if (previous[key] !== next[key]) setProp(el, listeners, key, next[key])
    }
    previous = next
  })
}

export const element = (tag: string, props: Props): View =>
  view(() => {
    const el =
      tag === "svg" || tag === "path" || tag === "circle"
        ? (document.createElementNS(
            "http://www.w3.org/2000/svg",
            tag,
          ) as unknown as HTMLElement)
        : document.createElement(tag)
    const listeners: Listeners = { handlers: new Map() }
    applyProps(el, listeners, props)
    if (typeof props["bind"] === "function") {
      applyBind(el, listeners, props["bind"] as Accessor<Props>)
    }
    append(el, props["children"] as Child)
    if (typeof props["ref"] === "function")
      (props["ref"] as (el: HTMLElement) => void)(el)
    return el
  })

export type Component<P> = (props: P) => Child

export const component = <P>(fn: Component<P>, props: P): View =>
  view(() => untrack(() => nodes(fn(props))))

/** Renders `children` while `when` is truthy, else `fallback`. */
export const Show = <T>(props: {
  readonly when: Accessor<T | null | undefined | false>
  readonly fallback?: Child
  readonly children: Child | ((value: Accessor<T>) => Child)
}): Child => {
  const open = computed(() => Boolean(props.when()))
  return () => {
    if (!open()) return props.fallback
    const children = props.children
    return typeof children === "function" && !isView(children)
      ? (children as (value: Accessor<T>) => Child)(() => props.when() as T)
      : children
  }
}

interface Row {
  readonly start: Comment
  readonly end: Comment
  readonly dispose: () => void
}

/**
 * A keyed list. Each item keeps its DOM and its owner while it stays in the
 * list (matched by `key`, default identity); only new items are built, and
 * moved rows are moved as whole ranges.
 */
export const For = <T>(props: {
  readonly each: Accessor<ReadonlyArray<T>>
  readonly key?: (item: T) => unknown
  readonly fallback?: Child
  readonly children: (item: T, index: number) => Child
}): View =>
  view(() => {
    const start = document.createComment("for")
    const end = document.createComment("/for")
    const fragment = document.createDocumentFragment()
    fragment.append(start, end)
    const keyOf = props.key ?? ((item: T) => item)
    let rows = new Map<unknown, Row>()
    let showingFallback = false
    watch(() => {
      const items = props.each()
      untrack(() => {
        const parent = end.parentNode!
        if (showingFallback) {
          clearBetween(start, end)
          showingFallback = false
        }
        const next = new Map<unknown, Row>()
        const ordered: Array<Row> = []
        items.forEach((item, index) => {
          const k = keyOf(item)
          let row = rows.get(k)
          if (row === undefined || next.has(k)) {
            row = root((dispose) => {
              const rowStart = document.createComment("")
              const rowEnd = document.createComment("")
              const built = document.createDocumentFragment()
              built.append(
                rowStart,
                ...nodes(props.children(item, index)),
                rowEnd,
              )
              parent.insertBefore(built, end)
              return { start: rowStart, end: rowEnd, dispose }
            })
          }
          next.set(k, row)
          ordered.push(row)
        })
        for (const [k, row] of rows) {
          if (next.get(k) !== row) {
            row.dispose()
            for (const node of range(row.start, row.end))
              parent.removeChild(node)
          }
        }
        rows = next
        let cursor: Node = start.nextSibling!
        for (const row of ordered) {
          if (row.start === cursor) {
            cursor = row.end.nextSibling!
            continue
          }
          for (const node of range(row.start, row.end))
            parent.insertBefore(node, cursor)
        }
        if (ordered.length === 0 && props.fallback !== undefined) {
          for (const node of nodes(props.fallback))
            parent.insertBefore(node, end)
          showingFallback = true
        }
      })
    })
    onCleanup(() => {
      for (const row of rows.values()) row.dispose()
    })
    return range(start, end)
  })

/** Renders a View into `container` under a fresh owner; returns its dispose. */
export const renderSync = (
  child: Child,
  container: Node,
  services: Context.Context<never> = Context.empty(),
): (() => void) =>
  root((dispose) => {
    provideContext(ServicesKey, services)
    const start = document.createComment("sigil")
    const end = document.createComment("/sigil")
    container.appendChild(start)
    for (const node of nodes(child)) container.appendChild(node)
    container.appendChild(end)
    onCleanup(() => {
      for (const node of range(start, end)) node.parentNode?.removeChild(node)
    })
    return dispose
  }, undefined)

/**
 * Renders into `container` for the lifetime of the Scope, with the services
 * the Effect runs with. The app's Layer is the only wiring:
 * `Layer.launch(Layer.effectDiscard(render(App, el)).pipe(Layer.provide(AppLive)))`.
 */
export const render = <R = never>(
  child: Child,
  container: Node,
): Effect.Effect<void, never, Scope.Scope | R> =>
  Effect.gen(function* () {
    const services = yield* Effect.context<R>()
    const dispose = renderSync(
      child,
      container,
      services as Context.Context<never>,
    )
    yield* Effect.addFinalizer(() => Effect.sync(dispose))
  })
