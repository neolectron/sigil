import {
  type Accessor,
  computed,
  type InjectionKey,
  injectionKey,
  provide,
  inject,
  untrack,
  watch,
} from "../signal/core.ts"
import {
  type Child,
  component,
  element,
  nodes,
  type Props,
  view,
} from "../render/view.ts"
import type { Location } from "./history.ts"
import {
  type AnyRoute,
  type AnyTypedRoute,
  type ContextOf,
  type DataOf,
  type HrefArgs,
  type ParamsOf,
  printHref,
  type SearchOf,
} from "./route.ts"
import type { Match, Router } from "./router.ts"

export const RouterKey = injectionKey<Router>("sigil/Router")
const OptionalRouterKey: InjectionKey<Router | null> = {
  id: RouterKey.id,
  defaultValue: null,
}
const DepthKey = injectionKey<number>("sigil/OutletDepth", 0)

/** The router provided by `RouterView` or `RouterProvider`; `caller` names the hook in the error. */
const routerFor = (caller: string): Router => {
  const router = inject(OptionalRouterKey)
  if (router === null)
    throw new Error(
      `${caller} needs a router: render this component under <RouterView router={router} /> or <RouterProvider router={router}>`,
    )
  return router
}

export const useRouter = (): Router => routerFor("useRouter")

const nearest = <
  K extends "pendingComponent" | "errorComponent" | "notFoundComponent",
>(
  route: AnyRoute,
  key: K,
): AnyRoute["options"][K] | undefined => {
  for (let r: AnyRoute | undefined = route; r !== undefined; r = r.parent) {
    const value = r.options[key]
    if (value !== undefined) return value
  }
  return undefined
}

/** Draws one match: its component, or its pending / error / not-found state. */
const renderMatch =
  (router: Router, match: Match, depth: number): Child =>
  () => {
    const status = match.status()
    return view(() => {
      provide(DepthKey, depth + 1)
      return untrack(() => {
        if (status === "pending")
          return nodes(nearest(match.route, "pendingComponent")?.())
        if (status === "notFound") {
          const NotFoundComponent = nearest(match.route, "notFoundComponent")
          return nodes(
            NotFoundComponent === undefined ? "Not found" : NotFoundComponent(),
          )
        }
        if (status === "error") {
          const ErrorComponent = nearest(match.route, "errorComponent")
          const error = match.error.peek()
          return nodes(
            ErrorComponent === undefined
              ? `Error: ${String(error)}`
              : ErrorComponent({ error, reset: () => router.invalidate() }),
          )
        }
        return nodes(() => {
          const Component = match.component()
          return Component === undefined ? Outlet() : untrack(Component)
        })
      })
    })
  }

const MatchAt = (router: Router, depth: number): Child => {
  const match = computed(() => router.matches()[depth])
  const unmatched = computed(
    () =>
      match() === undefined &&
      router.notFound() &&
      router.matches().length === depth,
  )
  return () => {
    const current = match()
    if (current !== undefined) return renderMatch(router, current, depth)
    if (!unmatched()) return null
    const parent = untrack(router.matches)[depth - 1]
    const NotFoundComponent =
      parent === undefined
        ? undefined
        : nearest(parent.route, "notFoundComponent")
    return NotFoundComponent === undefined
      ? "Not found"
      : untrack(NotFoundComponent)
  }
}

/** Renders the child match of the route that renders it. */
export const Outlet = component((): Child =>
  MatchAt(routerFor("Outlet"), inject(DepthKey)),
)

/** Makes `router` available to Links and `useMatch` outside the RouterView, such as in portals. */
export const RouterProvider = (props: {
  readonly router: Router
  readonly children: Child
}): Child =>
  view(() => {
    provide(RouterKey, props.router)
    return nodes(props.children)
  })

/** The root of a routed app: provides the router and keeps the document title in sync. */
export const RouterView = (props: { readonly router: Router }): Child =>
  view(() => {
    provide(RouterKey, props.router)
    provide(DepthKey, 0)
    watch(() => {
      const titles = props.router
        .meta()
        .flatMap((meta) => (meta.title === undefined ? [] : [meta.title]))
      const title = titles[titles.length - 1]
      if (title !== undefined && typeof document !== "undefined")
        document.title = title
    })
    return nodes(MatchAt(props.router, 0))
  })

export interface MatchHandle<T extends AnyTypedRoute> {
  readonly data: Accessor<DataOf<T>>
  readonly params: ParamsOf<T>
  readonly search: Accessor<SearchOf<T>>
  readonly context: Accessor<ContextOf<T>>
  /** Navigates to the same route with new search params, keeping the rest. */
  readonly setSearch: (
    update: (search: SearchOf<T>) => Partial<SearchOf<T>>,
    options?: { readonly replace?: boolean },
  ) => void
}

/**
 * The typed data of `route`, from inside its component or any descendant.
 * A match keeps its identity while its id is the same, so these accessors stay
 * valid while the component is mounted.
 */
export const useMatch = <T extends AnyTypedRoute>(route: T): MatchHandle<T> => {
  const router = routerFor("useMatch")
  const match = untrack(() => router.matches().find((m) => m.route === route))
  if (match === undefined)
    throw new Error(
      `useMatch(${route.fullPath}): that route is not matched at "${untrack(router.location).pathname}". Call useMatch(route) only in the component of that route or of a route below it; elsewhere read useRouter().matches(), or pass the data down as a prop`,
    )
  return {
    data: () => match.data() as DataOf<T>,
    params: match.params as ParamsOf<T>,
    search: () => match.search() as SearchOf<T>,
    context: () => match.context() as ContextOf<T>,
    setSearch: (update, options) => {
      const search = {
        ...match.search.peek(),
        ...update(match.search.peek() as SearchOf<T>),
      }
      router.navigate(
        printHref(route, { params: match.params, search }),
        options,
      )
    },
  }
}

export type LinkProps<T extends AnyTypedRoute> = {
  readonly to: T
  readonly children?: Child
  readonly class?: string
  readonly preload?: "intent" | false
} & ([] extends HrefArgs<ParamsOf<T>, SearchOf<T>>
  ? Partial<NonNullable<HrefArgs<ParamsOf<T>, SearchOf<T>>[0]>>
  : HrefArgs<ParamsOf<T>, SearchOf<T>>[0]) &
  Omit<Props, "children" | "class" | "href">

const isActive = (
  location: Location,
  href: string,
  exact: boolean,
): boolean => {
  const pathname = new URL(href, "http://sigil.local").pathname
  if (exact) return location.pathname === pathname
  return (
    location.pathname === pathname ||
    (location.pathname.startsWith(pathname === "/" ? "/" : `${pathname}/`) &&
      pathname !== "/")
  )
}

/**
 * A typed `<a>`: prints its href from the route, navigates on click, preloads
 * on hover and focus after `preloadDelay` (cancelled if the pointer leaves),
 * and marks itself `data-status="active"` / `aria-current="page"`.
 */
export const Link: <T extends AnyTypedRoute>(props: LinkProps<T>) => Child =
  component(<T extends AnyTypedRoute>(props: LinkProps<T>): Child => {
    const router = routerFor("Link")
    const { to, params, search, hash, preload, children, ...rest } =
      props as LinkProps<T> & {
        readonly params?: Record<string, unknown>
        readonly search?: Record<string, unknown>
        readonly hash?: string
      }
    const href = printHref(to, { params, search, hash })
    const intent = preload ?? router.defaults.preload
    return element("a", {
      ...rest,
      href,
      "data-status": () =>
        isActive(router.location(), href, false) ? "active" : undefined,
      "aria-current": () =>
        isActive(router.location(), href, true) ? "page" : undefined,
      onClick: (event: MouseEvent) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return
        event.preventDefault()
        router.navigate(href)
      },
      onMouseEnter: () => intent === "intent" && router.preload(href),
      onFocus: () => intent === "intent" && router.preload(href),
      onTouchStart: () => intent === "intent" && router.preload(href),
      onMouseLeave: () => router.cancelPreload(href),
      children,
    })
  })

/** A thin bar while a navigation loads, for the layout. */
export const usePending = (): Accessor<boolean> =>
  routerFor("usePending").pending
