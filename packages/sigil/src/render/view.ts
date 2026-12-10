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

/**
 * The renderer port. Views are descriptions that do not know their host: a
 * renderer supplies a Host and builds them into its own node type. The DOM
 * host is `sigil/dom`, the in-memory tree host (strings, terminals, tests) is
 * `sigil/tree`, and an adapter for another engine implements these ten calls.
 */
export interface HostNode {
  readonly "~sigil/HostNode": unique symbol
}

export interface Host {
  readonly createElement: (tag: string) => HostNode
  readonly createText: (text: string) => HostNode
  readonly isText: (node: HostNode) => boolean
  readonly setText: (node: HostNode, text: string) => void
  /** An invisible node that marks the edge of a reactive range. */
  readonly createMarker: (label: string) => HostNode
  /** A detached container, so a range can update before it is attached. */
  readonly createFragment: () => HostNode
  readonly parent: (node: HostNode) => HostNode | null
  readonly next: (node: HostNode) => HostNode | null
  readonly insert: (
    parent: HostNode,
    node: HostNode,
    before: HostNode | null,
  ) => void
  readonly remove: (node: HostNode) => void
  /** Sets one prop; `on*` keys are event handlers, `undefined` removes. */
  readonly setProp: (element: HostNode, key: string, value: unknown) => void
}

let activeHost: Host | undefined

/** Runs `fn` with `host` as the host every View built inside it uses. */
export const withHost = <A>(host: Host, fn: () => A): A => {
  const previous = activeHost
  activeHost = host
  try {
    return fn()
  } finally {
    activeHost = previous
  }
}

const currentHost = (): Host => {
  if (activeHost === undefined)
    throw new Error("sigil: a View was built outside of a renderer")
  return activeHost
}

const ViewTypeId: unique symbol = Symbol.for("sigil/View")

/**
 * A lazily built piece of UI. `T` is the tag of its root element, which lets
 * a view API type children: a list accepts only `View<"li">`. Views built by
 * fragments, components without a declared tag and regions are `View<string>`.
 */
export interface View<out T extends string = string> {
  readonly [ViewTypeId]: { readonly tag: T }
  readonly build: () => ReadonlyArray<HostNode>
}

/** Content made of `V`: a value, nothing, an accessor of content or a list of content. */
export type Content<V> =
  | V
  | null
  | undefined
  | false
  | Accessor<Content<V>>
  | ReadonlyArray<Content<V>>

/** Any child: views, text, and their reactive or list forms. */
export type Child = Content<View | string | number | true>

/** Children restricted to views whose root element is one of `T`. */
export type Only<T extends string> = Content<View<T>>

export const view = <T extends string = string>(
  build: () => ReadonlyArray<HostNode>,
): View<T> => ({ [ViewTypeId]: { tag: undefined as never }, build })

export const isView = (u: unknown): u is View =>
  typeof u === "object" && u !== null && ViewTypeId in u

/** Builds every node of `child`, in order. Accessors become reactive regions. */
export const nodes = (
  child: Child,
  out: Array<HostNode> = [],
): Array<HostNode> => {
  if (child === null || child === undefined || typeof child === "boolean")
    return out
  if (typeof child === "string" || typeof child === "number") {
    out.push(currentHost().createText(String(child)))
  } else if (Array.isArray(child)) {
    for (const c of child as ReadonlyArray<Child>) nodes(c, out)
  } else if (isView(child)) {
    out.push(...child.build())
  } else if (typeof child === "function") {
    region(child as Accessor<Child>, out)
  }
  return out
}

const clearBetween = (host: Host, start: HostNode, end: HostNode): void => {
  for (
    let node = host.next(start);
    node !== null && node !== end;
    node = host.next(start)
  )
    host.remove(node)
}

/** The nodes from `start` to `end`, both included, as they are attached now. */
const range = (host: Host, start: HostNode, end: HostNode): Array<HostNode> => {
  const out: Array<HostNode> = []
  for (
    let node: HostNode | null = start;
    node !== null;
    node = host.next(node)
  ) {
    out.push(node)
    if (node === end) break
  }
  return out
}

/**
 * A reactive region between two markers. Updates replace whatever is between
 * the markers now (including nodes a nested region inserted later). A text
 * value updates the existing text node in place.
 */
const region = (accessor: Accessor<Child>, out: Array<HostNode>): void => {
  const host = currentHost()
  const start = host.createMarker("")
  const end = host.createMarker("")
  const fragment = host.createFragment()
  host.insert(fragment, start, null)
  host.insert(fragment, end, null)
  watch(() =>
    withHost(host, () => {
      const value = accessor()
      const only = host.next(start)
      if (
        (typeof value === "string" || typeof value === "number") &&
        only !== null &&
        only !== end &&
        host.next(only) === end &&
        host.isText(only)
      ) {
        host.setText(only, String(value))
        return
      }
      const next = untrack(() => nodes(value))
      clearBetween(host, start, end)
      const parent = host.parent(end)!
      for (const node of next) host.insert(parent, node, end)
    }),
  )
  out.push(...range(host, start, end))
}

export type Props = Readonly<Record<string, unknown>>

/**
 * Builds one element. A function value for a non-event prop is reactive;
 * `bind` spreads a reactive prop bag (a machine part), patching keys that
 * appear, change or disappear; `ref` receives the host node.
 */
export const element = <T extends string>(
  tag: T,
  props: Props,
  children?: Child,
): View<T> =>
  view<T>(() => {
    const host = currentHost()
    const el = host.createElement(tag)
    for (const key in props) {
      if (key === "children" || key === "ref" || key === "bind") continue
      const value = props[key]
      if (typeof value === "function" && !key.startsWith("on")) {
        watch(() => host.setProp(el, key, (value as Accessor<unknown>)()))
      } else {
        host.setProp(el, key, value)
      }
    }
    const bind = props["bind"]
    if (typeof bind === "function") {
      let previous: Props = {}
      watch(() => {
        const next = (bind as Accessor<Props>)()
        for (const key in previous) {
          if (!(key in next)) host.setProp(el, key, undefined)
        }
        for (const key in next) {
          if (previous[key] !== next[key]) host.setProp(el, key, next[key])
        }
        previous = next
      })
    }
    for (const node of nodes(children ?? (props["children"] as Child)))
      host.insert(el, node, null)
    const ref = props["ref"]
    if (typeof ref === "function") (ref as (el: HostNode) => void)(el)
    return [el]
  })

/** The tag a view-returning function produces, for typed children. */
export type TagOf<V> = V extends View<infer T> ? T : string

/**
 * Declares a component: `fn` runs when the view is built, under the owner
 * that inserts it, so it can read context, start machines and fork Effects.
 * Its root tag is kept, so `component((p) => h.li(...))` fits in a list.
 */
export const component =
  <P, V extends Child>(fn: (props: P) => V) =>
  (props: P): View<TagOf<V>> =>
    view<TagOf<V>>(() => untrack(() => nodes(fn(props))))

/** Renders `children` while `when` is truthy, else `fallback`. */
export const Show = <T, V extends Child, F extends Child = undefined>(props: {
  readonly when: Accessor<T | null | undefined | false>
  readonly fallback?: F
  readonly children: V | ((value: Accessor<T>) => V)
}): Accessor<V | F | undefined> => {
  const open = computed(() => Boolean(props.when()))
  return () => {
    if (!open()) return props.fallback
    const children = props.children
    return typeof children === "function"
      ? (children as (value: Accessor<T>) => V)(() => props.when() as T)
      : children
  }
}

interface Row {
  readonly start: HostNode
  readonly end: HostNode
  readonly dispose: () => void
}

/**
 * A keyed list. Each item keeps its nodes and its owner while it stays in the
 * list (matched by `key`, default identity); only new items are built, and
 * moved rows are moved as whole ranges. The result keeps the row tag.
 */
export const For = <T, V extends Child>(props: {
  readonly each: Accessor<ReadonlyArray<T>>
  readonly key?: (item: T) => unknown
  readonly fallback?: V
  readonly children: (item: T, index: number) => V
}): View<TagOf<V>> =>
  view<TagOf<V>>(() => {
    const host = currentHost()
    const start = host.createMarker("for")
    const end = host.createMarker("/for")
    const fragment = host.createFragment()
    host.insert(fragment, start, null)
    host.insert(fragment, end, null)
    const keyOf = props.key ?? ((item: T) => item)
    let rows = new Map<unknown, Row>()
    let showingFallback = false
    watch(() => {
      const items = props.each()
      untrack(() =>
        withHost(host, () => {
          const parent = host.parent(end)!
          if (showingFallback) {
            clearBetween(host, start, end)
            showingFallback = false
          }
          const next = new Map<unknown, Row>()
          const ordered: Array<Row> = []
          items.forEach((item, index) => {
            const k = keyOf(item)
            let row = rows.get(k)
            if (row === undefined || next.has(k)) {
              row = root((dispose) => {
                const rowStart = host.createMarker("")
                const rowEnd = host.createMarker("")
                host.insert(parent, rowStart, end)
                for (const node of nodes(props.children(item, index)))
                  host.insert(parent, node, end)
                host.insert(parent, rowEnd, end)
                return { start: rowStart, end: rowEnd, dispose }
              })
            }
            next.set(k, row)
            ordered.push(row)
          })
          for (const [k, row] of rows) {
            if (next.get(k) !== row) {
              row.dispose()
              for (const node of range(host, row.start, row.end))
                host.remove(node)
            }
          }
          rows = next
          let cursor: HostNode = host.next(start)!
          for (const row of ordered) {
            if (row.start === cursor) {
              cursor = host.next(row.end)!
              continue
            }
            for (const node of range(host, row.start, row.end))
              host.insert(parent, node, cursor)
          }
          if (ordered.length === 0 && props.fallback !== undefined) {
            for (const node of nodes(props.fallback))
              host.insert(parent, node, end)
            showingFallback = true
          }
        }),
      )
    })
    onCleanup(() => {
      for (const row of rows.values()) row.dispose()
    })
    return range(host, start, end)
  })

/**
 * Renders `child` into `container` with `host`, under a fresh owner that
 * provides `services` to every Effect started below. Returns its dispose.
 */
export const mount = (
  host: Host,
  child: Child,
  container: HostNode,
  services: Context.Context<never> = Context.empty(),
): (() => void) =>
  root((dispose) => {
    provideContext(ServicesKey, services)
    return withHost(host, () => {
      const start = host.createMarker("sigil")
      const end = host.createMarker("/sigil")
      host.insert(container, start, null)
      for (const node of nodes(child)) host.insert(container, node, null)
      host.insert(container, end, null)
      onCleanup(() => {
        for (const node of range(host, start, end)) host.remove(node)
      })
      return dispose
    })
  }, undefined)

/**
 * Mounts for the lifetime of the Scope, with the services the Effect runs
 * with: `Layer.effectDiscard(mountScoped(host, App(), el))` is the app.
 */
export const mountScoped = <R = never>(
  host: Host,
  child: Child,
  container: HostNode,
): Effect.Effect<void, never, Scope.Scope | R> =>
  Effect.gen(function* () {
    const services = yield* Effect.context<R>()
    const dispose = mount(
      host,
      child,
      container,
      services as Context.Context<never>,
    )
    yield* Effect.addFinalizer(() => Effect.sync(dispose))
  })
