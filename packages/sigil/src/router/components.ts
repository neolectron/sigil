import { Cause, type Scope } from "effect"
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
  type ServiceFreeChild,
  type ServicesOf,
  type View,
  view,
} from "../render/view.ts"
import { RuntimeKey } from "../signal/services.ts"
import type { Location } from "./history.ts"
import {
  type AnyRoute,
  type AnyTypedRoute,
  type HrefArgs,
  type MatchHandle,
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
  (router: Router, match: Match, depth: number): ServiceFreeChild =>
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
          const cause = match.cause.peek() ?? Cause.empty
          return nodes(
            ErrorComponent === undefined
              ? `Error: ${String(Cause.squash(cause))}`
              : ErrorComponent({ cause, reset: () => router.invalidate() }),
          )
        }
        return nodes(() => {
          const page = match.component()
          return page === undefined
            ? Outlet()
            : untrack(() =>
                component(
                  page as (handle: MatchHandle<AnyTypedRoute>) => Child,
                )(handleOf(router, match)),
              )
        })
      })
    })
  }

const MatchAt = (router: Router, depth: number): ServiceFreeChild => {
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
export const Outlet: () => View<string, Scope.Scope> = component(
  (): ServiceFreeChild => MatchAt(routerFor("Outlet"), inject(DepthKey)),
)

/** Makes `router` available to Links and `usePending` outside the RouterView, such as in portals. */
export const RouterProvider = <C extends Child>(props: {
  readonly router: Router
  readonly children: C
}): View<string, ServicesOf<C>> =>
  view<string, ServicesOf<C>>(() => {
    provide(RouterKey, props.router)
    return nodes(props.children)
  })

/**
 * The root of a routed app: provides the router, runs pages with the services
 * `Router.make` was given, and keeps the document title in sync.
 */
export const RouterView = (props: {
  readonly router: Router
}): View<string, never> =>
  view(() => {
    provide(RouterKey, props.router)
    provide(RuntimeKey, props.router.runtime)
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

/** The page argument for `match`: its typed data, kept by identity while the page is mounted. */
const handleOf = (
  router: Router,
  match: Match,
): MatchHandle<AnyTypedRoute> => ({
  data: () => match.data(),
  params: match.params,
  search: () => match.search(),
  context: () => match.context(),
  setSearch: (update, options) => {
    const search = { ...match.search.peek(), ...update(match.search.peek()) }
    router.navigate(
      printHref(match.route, { params: match.params, search }),
      options,
    )
  },
})

export type LinkProps<T extends AnyTypedRoute> = {
  readonly to: T
  readonly children?: ServiceFreeChild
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
export const Link: <T extends AnyTypedRoute>(
  props: LinkProps<T>,
) => View<"a", never> = component(
  <T extends AnyTypedRoute>(props: LinkProps<T>): View<"a", never> => {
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
  },
)

/** A thin bar while a navigation loads, for the layout. */
export const usePending = (): Accessor<boolean> =>
  routerFor("usePending").pending
