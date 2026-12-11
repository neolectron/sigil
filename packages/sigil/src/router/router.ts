import {
  Cause,
  Clock,
  Effect,
  Exit,
  Fiber,
  FiberHandle,
  FiberMap,
  Option,
  Predicate,
  Scope,
} from "effect"
import { makeRuntime } from "../render/scoped.ts"
import type { Runtime } from "../signal/services.ts"
import * as FindMyWay from "effect/http/FindMyWay"
import { batch, type Accessor, type Signal, signal } from "../signal/core.ts"
import type { History, HistoryAction, Location } from "./history.ts"
import {
  type AnyRoute,
  type Lazy,
  type Page,
  type AnyPageComponent,
  parseSearchValue,
  type Redirect,
  type RouteMeta,
} from "./route.ts"

/**
 * The client router. Matching is FindMyWay, the radix tree under Effect's
 * HttpRouter; a navigation is one Effect: `beforeLoad` serially down the
 * branch (middleware), then every `loader` in parallel (handlers). A newer
 * navigation interrupts the older fiber, which interrupts its loaders. Every
 * fiber (navigations, loaders, preloads, revalidations) belongs to the Scope
 * `Router.make` runs in, with its services, so closing that Scope stops them
 * all, and `TestClock`, loggers and tracers apply. A navigation is traced as
 * `sigil.navigate`, with a `sigil.beforeLoad` and a `sigil.loader` span per
 * route.
 */

export interface Defaults {
  /** Preload on hover and focus. sigil turns this on; TanStack leaves it off. */
  readonly preload: "intent" | false
  readonly preloadDelay: number
  /** How long loaded data is fresh. 0: revalidate in the background on every entry. */
  readonly staleTime: number
  /** How long preloaded data is fresh, so a hover then a click loads once. */
  readonly preloadStaleTime: number
  /** How long unused cache entries are kept. */
  readonly gcTime: number
  /** Keep the old page until this long, then show the pending component. */
  readonly pendingMs: number
  /** Once shown, keep the pending component at least this long (no flash). */
  readonly pendingMinMs: number
  readonly scrollRestoration: boolean
}

export const defaults: Defaults = {
  preload: "intent",
  preloadDelay: 50,
  staleTime: 0,
  preloadStaleTime: 30_000,
  gcTime: 5 * 60_000,
  pendingMs: 1000,
  pendingMinMs: 500,
  scrollRestoration: true,
}

export type MatchStatus = "pending" | "success" | "error" | "notFound"

/** One route of the current branch. Kept by identity while its id stays the same. */
export interface Match {
  readonly id: string
  readonly route: AnyRoute
  readonly params: Record<string, unknown>
  readonly search: Signal<Record<string, unknown>>
  readonly context: Signal<Record<string, unknown>>
  readonly data: Signal<unknown>
  readonly status: Signal<MatchStatus>
  /** Why the match failed: its loader's or beforeLoad's typed failures, defects apart. */
  readonly cause: Signal<Cause.Cause<unknown> | undefined>
  readonly component: Signal<AnyPageComponent | undefined>
}

interface CacheEntry {
  data: unknown
  updatedAt: number
  preload: boolean
}

export interface Router {
  readonly location: Accessor<Location>
  readonly matches: Accessor<ReadonlyArray<Match>>
  /** True when no route matched the URL: the deepest Outlet renders the nearest notFoundComponent. */
  readonly notFound: Accessor<boolean>
  /** True while a navigation is loading (the old page is still shown). */
  readonly pending: Accessor<boolean>
  readonly navigate: (
    href: string,
    options?: { readonly replace?: boolean },
  ) => void
  /** Schedules an intent preload after `preloadDelay`; `cancelPreload` drops it. */
  readonly preload: (href: string) => void
  readonly cancelPreload: (href: string) => void
  /** Marks every cached loader result stale and reloads the current matches. */
  readonly invalidate: () => void
  readonly back: () => void
  readonly meta: Accessor<ReadonlyArray<RouteMeta>>
  readonly defaults: Defaults
  /** Succeeds once the current navigation has committed. */
  readonly settled: Effect.Effect<void>
  /** Runs page bodies with the services `Router.make` was given, in its Scope. */
  readonly runtime: Runtime
}

interface Resolved {
  readonly route: AnyRoute
  readonly branch: ReadonlyArray<AnyRoute>
  readonly params: Record<string, unknown>
  readonly search: Record<string, unknown>
  readonly notFound: boolean
}

const branchOf = (route: AnyRoute): Array<AnyRoute> => {
  const out: Array<AnyRoute> = []
  for (let r: AnyRoute | undefined = route; r !== undefined; r = r.parent)
    out.unshift(r)
  return out
}

const leaves = (
  route: AnyRoute,
  out: Array<AnyRoute> = [],
): Array<AnyRoute> => {
  if (route.children.length === 0) out.push(route)
  for (const child of route.children) leaves(child, out)
  return out
}

const rawSearch = (search: string): Record<string, unknown> => {
  const out: Record<string, unknown> = {}
  for (const [key, value] of new URLSearchParams(search))
    out[key] = parseSearchValue(value)
  return out
}

const resolveComponent = (
  component: AnyPageComponent | Lazy<AnyPageComponent> | undefined,
) =>
  component === undefined || typeof component === "function"
    ? Effect.succeed(component)
    : Effect.promise(() => component.load())

/** The `Redirect` a loader or beforeLoad failed with, found by its tag. */
const redirectOf = (cause: Cause.Cause<unknown>): Redirect | undefined => {
  const error = Cause.findErrorOption(cause)
  return Option.isSome(error) && Predicate.isTagged(error.value, "Redirect")
    ? (error.value as Redirect)
    : undefined
}

const isNotFound = (cause: Cause.Cause<unknown>): boolean => {
  const error = Cause.findErrorOption(cause)
  return Option.isSome(error) && Predicate.isTagged(error.value, "NotFound")
}

export interface RouterOptions<Pages> {
  readonly root: AnyRoute
  readonly history: History
  /** One page per route that renders something; a route without one renders its children. */
  readonly pages: Pages
  readonly context?: Record<string, unknown>
  readonly defaults?: Partial<Defaults>
}

/** The services the pages and their routes' loaders need. */
export type PagesServices<Pages extends ReadonlyArray<Page<unknown>>> =
  Pages[number] extends infer P ? (P extends Page<infer R> ? R : never) : never

const covered = (
  route: AnyRoute,
  pages: ReadonlyMap<AnyRoute, unknown>,
): boolean =>
  pages.has(route) || route.children.some((child) => covered(child, pages))

const checkPages = (
  route: AnyRoute,
  pages: ReadonlyMap<AnyRoute, unknown>,
): void => {
  const loads =
    route.options.loader !== undefined || route.options.beforeLoad !== undefined
  if (loads && !covered(route, pages))
    throw new Error(
      `Router.make: route "${route.fullPath}" loads data but neither it nor a route below it has a page, so the services of its loader are not checked. Add Route.page(route, (match) => ...) to pages`,
    )
  for (const child of route.children) checkPages(child, pages)
}

type Outcome =
  | {
      readonly _tag: "Loaded"
      readonly data: unknown
      readonly revalidate: Effect.Effect<unknown, unknown> | undefined
      readonly component: AnyPageComponent | undefined
    }
  | { readonly _tag: "Failed"; readonly cause: Cause.Cause<unknown> }

/** A loader's or beforeLoad's failure as an outcome; a `Redirect` stays a failure, for the navigation. */
const settle = (
  effect: Effect.Effect<Outcome, unknown>,
): Effect.Effect<Outcome, Redirect> =>
  Effect.catchCause(effect, (cause) => {
    const redirect = redirectOf(cause)
    return redirect === undefined
      ? Effect.succeed<Outcome>({ _tag: "Failed", cause })
      : Effect.fail(redirect)
  })

/**
 * The router of an app. Requires the services of every page and loader, so a
 * missing one is a type error where the app is assembled. Its fibers belong
 * to the Scope: closing it interrupts and awaits them.
 */
export const make = <const Pages extends ReadonlyArray<Page<unknown>>>(
  options: RouterOptions<Pages>,
): Effect.Effect<
  Router,
  never,
  Exclude<PagesServices<Pages>, Scope.Scope> | Scope.Scope
> =>
  Effect.gen(function* () {
    const pages = new Map(
      options.pages.map((page) => [page.route, page.component]),
    )
    checkPages(options.root, pages)
    type R = never
    const config: Defaults = { ...defaults, ...options.defaults }
    const scope = yield* Scope.Scope
    const runtime = yield* makeRuntime
    const runNavigation = yield* FiberHandle.makeRuntime<
      R,
      unknown,
      Redirect | undefined
    >()
    const preloads = yield* FiberMap.make<string>()
    const runPreload = yield* FiberMap.runtime(preloads)<R>()
    const loads = yield* FiberMap.make<string>()
    const matcher = FindMyWay.make<AnyRoute>({
      ignoreTrailingSlash: true,
      caseSensitive: true,
    })
    for (const leaf of leaves(options.root))
      matcher.on("GET", leaf.fullPath as FindMyWay.PathInput, leaf)

    const cache = new Map<string, CacheEntry>()
    const location = signal(options.history.location())
    const matches = signal<ReadonlyArray<Match>>([])
    const pending = signal(false)
    const notFoundSignal = signal(false)
    let current: Fiber.Fiber<Redirect | undefined, unknown> | undefined
    let settledWaiters: Array<() => void> = []

    const resolve = (loc: Location): Resolved => {
      const found = matcher.find("GET", loc.pathname)
      const search = rawSearch(loc.search)
      if (found !== undefined) {
        const params = found.handler.decodeParams(found.params)
        if (Option.isSome(params)) {
          return {
            route: found.handler,
            branch: branchOf(found.handler),
            params: params.value,
            search: found.handler.decodeSearch(search),
            notFound: false,
          }
        }
      }
      return {
        route: options.root,
        branch: [options.root],
        params: {},
        search: {},
        notFound: true,
      }
    }

    /** route id + its own path params + its loaderDeps: the cache, dedup and remount key. */
    const matchId = (
      route: AnyRoute,
      params: Record<string, unknown>,
      search: Record<string, unknown>,
    ) => {
      const names = Array.from(
        route.fullPath.matchAll(/:([A-Za-z0-9_]+)|\*/g),
        (m) => m[1] ?? "*",
      )
      const own = names.map((name) => params[name])
      const deps = route.options.loaderDeps?.({ search })
      return `${route.id}|${JSON.stringify(own)}|${deps === undefined ? "" : JSON.stringify(deps)}`
    }

    const makeMatch = (
      route: AnyRoute,
      id: string,
      params: Record<string, unknown>,
      search: Record<string, unknown>,
    ): Match => ({
      id,
      route,
      params,
      search: signal(search),
      context: signal({}),
      data: signal<unknown>(undefined),
      status: signal<MatchStatus>("pending"),
      cause: signal<Cause.Cause<unknown> | undefined>(undefined),
      component: signal<AnyPageComponent | undefined>(undefined),
    })

    const optionOf = <
      K extends
        | "staleTime"
        | "preloadStaleTime"
        | "gcTime"
        | "pendingMs"
        | "pendingMinMs",
    >(
      route: AnyRoute,
      key: K,
    ): number => {
      for (let r: AnyRoute | undefined = route; r !== undefined; r = r.parent) {
        const value = r.options[key]
        if (value !== undefined) return value
      }
      return config[key]
    }

    /** Runs one loader through the cache: fresh hit, stale hit plus background reload, or a load. */
    const load = (
      route: AnyRoute,
      id: string,
      args: {
        readonly params: Record<string, unknown>
        readonly search: Record<string, unknown>
        readonly context: Record<string, unknown>
        readonly deps: unknown
      },
      preload: boolean,
    ): Effect.Effect<
      {
        readonly data: unknown
        readonly revalidate: Effect.Effect<unknown, unknown> | undefined
      },
      unknown
    > =>
      Effect.gen(function* () {
        const loader = route.options.loader
        if (loader === undefined)
          return { data: undefined, revalidate: undefined }
        const now = yield* Clock.currentTimeMillis
        const entry = cache.get(id)
        const fetch = Effect.gen(function* () {
          const running = FiberMap.getUnsafe(loads, id)
          if (Option.isSome(running)) return yield* Fiber.join(running.value)
          // The loads map owns the fiber, so a preload keeps warming the cache after its caller is gone.
          const fiber = yield* FiberMap.run(
            loads,
            id,
            (
              loader({ ...args, preload }) as Effect.Effect<unknown, unknown, R>
            ).pipe(
              Effect.withSpan("sigil.loader", {
                attributes: { route: route.id, preload },
              }),
            ),
          )
          // A navigation that is superseded stops its own loads.
          const exit = yield* Fiber.await(fiber).pipe(
            Effect.onInterrupt(() =>
              preload ? Effect.void : Fiber.interrupt(fiber),
            ),
          )
          if (Exit.isFailure(exit)) return yield* Effect.failCause(exit.cause)
          cache.set(id, {
            data: exit.value,
            updatedAt: yield* Clock.currentTimeMillis,
            preload,
          })
          return exit.value
        })
        if (entry !== undefined) {
          const age = now - entry.updatedAt
          const staleTime = entry.preload
            ? optionOf(route, "preloadStaleTime")
            : optionOf(route, "staleTime")
          if (age < staleTime)
            return { data: entry.data, revalidate: undefined }
          if (age < optionOf(route, "gcTime"))
            return { data: entry.data, revalidate: fetch }
        }
        return { data: yield* fetch, revalidate: undefined }
      })

    const sweep = Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis
      for (const [id, entry] of cache) {
        if (now - entry.updatedAt > config.gcTime) cache.delete(id)
      }
    })

    /** beforeLoad down the branch; returns each route's accumulated context. */
    const runBeforeLoads = Effect.fnUntraced(function* (
      resolved: Resolved,
      preload: boolean,
    ) {
      let context: Record<string, unknown> = { ...options.context }
      const contexts: Array<Record<string, unknown>> = []
      for (const route of resolved.branch) {
        const beforeLoad = route.options.beforeLoad
        if (beforeLoad !== undefined) {
          const own = yield* (
            beforeLoad({
              params: resolved.params,
              search: resolved.search,
              context,
              preload,
            }) as Effect.Effect<Record<string, unknown> | undefined, unknown, R>
          ).pipe(
            Effect.withSpan("sigil.beforeLoad", {
              attributes: { route: route.id, preload },
            }),
          )
          if (own !== undefined) context = { ...context, ...own }
        }
        contexts.push(context)
      }
      return contexts
    })

    const commit = (
      loc: Location,
      next: ReadonlyArray<Match>,
      contexts: ReadonlyArray<Record<string, unknown>>,
      outcomes: ReadonlyArray<Outcome> | undefined,
      notFound: boolean,
    ) =>
      batch(() => {
        next.forEach((match, i) => {
          match.context.set(contexts[i] ?? {})
          const resolvedSearch = match.route.decodeSearch(rawSearch(loc.search))
          if (
            JSON.stringify(resolvedSearch) !==
            JSON.stringify(match.search.peek())
          )
            match.search.set(resolvedSearch)
          const outcome = outcomes?.[i]
          if (outcome === undefined) {
            if (match.status.peek() !== "success") match.status.set("pending")
          } else if (outcome._tag === "Loaded") {
            match.data.set(outcome.data)
            match.component.set(outcome.component)
            match.cause.set(undefined)
            match.status.set("success")
          } else {
            match.cause.set(outcome.cause)
            match.status.set(isNotFound(outcome.cause) ? "notFound" : "error")
          }
        })
        notFoundSignal.set(notFound)
        location.set(loc)
        matches.set(next)
      })

    /** One navigation; succeeds with the `Redirect` to follow, if any. */
    const navigation = Effect.fn("sigil.navigate")(function* (
      loc: Location,
      force: boolean,
    ) {
      yield* Effect.annotateCurrentSpan("href", loc.href)
      yield* sweep
      const resolved = resolve(loc)
      const previous = new Map(matches.peek().map((m) => [m.id, m]))
      const ids = resolved.branch.map((route) =>
        matchId(route, resolved.params, resolved.search),
      )
      const contexts = yield* runBeforeLoads(resolved, false).pipe(
        Effect.map((contexts) => ({ _tag: "Ok" as const, contexts })),
        Effect.catchCause((cause) => {
          const redirect = redirectOf(cause)
          return redirect === undefined
            ? Effect.succeed({ _tag: "Failed" as const, cause })
            : Effect.fail(redirect)
        }),
      )
      const next = resolved.branch.map(
        (route, i) =>
          previous.get(ids[i]!) ??
          makeMatch(route, ids[i]!, resolved.params, resolved.search),
      )

      const loadMatch = (
        match: Match,
        i: number,
      ): Effect.Effect<Outcome, Redirect> => {
        const component = resolveComponent(pages.get(match.route))
        if (
          !force &&
          previous.get(match.id) === match &&
          match.status.peek() === "success"
        ) {
          return component.pipe(
            Effect.map((component): Outcome => ({
              _tag: "Loaded",
              data: match.data.peek(),
              revalidate: undefined,
              component,
            })),
          )
        }
        const args = {
          params: resolved.params,
          search: resolved.search,
          context: contexts._tag === "Ok" ? contexts.contexts[i]! : {},
          deps: match.route.options.loaderDeps?.({ search: resolved.search }),
        }
        return settle(
          Effect.all([load(match.route, match.id, args, false), component], {
            concurrency: 2,
          }).pipe(
            Effect.map(([loaded, component]): Outcome => ({
              _tag: "Loaded",
              data: loaded.data,
              revalidate: loaded.revalidate,
              component,
            })),
          ),
        )
      }
      const loadAll = Effect.forEach(next, loadMatch, {
        concurrency: "unbounded",
      })

      const outcomes =
        contexts._tag === "Failed"
          ? next.map((): Outcome => ({ _tag: "Failed", cause: contexts.cause }))
          : yield* Effect.gen(function* () {
              const loading = yield* Effect.forkChild(loadAll)
              const early = yield* Fiber.join(loading).pipe(
                Effect.timeoutOption(optionOf(resolved.route, "pendingMs")),
              )
              if (Option.isSome(early)) return early.value
              // Too slow: show the new branch with its pending components, then finish.
              commit(loc, next, contexts.contexts, undefined, resolved.notFound)
              const shownAt = yield* Clock.currentTimeMillis
              const outcomes = yield* Fiber.join(loading)
              const elapsed = (yield* Clock.currentTimeMillis) - shownAt
              const minimum = optionOf(resolved.route, "pendingMinMs")
              if (elapsed < minimum) yield* Effect.sleep(minimum - elapsed)
              return outcomes
            })

      commit(
        loc,
        next,
        contexts._tag === "Ok" ? contexts.contexts : next.map(() => ({})),
        outcomes,
        resolved.notFound,
      )

      for (let i = 0; i < next.length; i++) {
        const outcome = outcomes[i]!
        if (outcome._tag !== "Loaded" || outcome.revalidate === undefined)
          continue
        const match = next[i]!
        yield* Effect.forkIn(
          outcome.revalidate.pipe(
            Effect.tap((data) => Effect.sync(() => match.data.set(data))),
            Effect.ignore,
          ),
          scope,
        )
      }
      return undefined
    })

    const finish = () => {
      pending.set(false)
      const waiters = settledWaiters
      settledWaiters = []
      for (const waiter of waiters) waiter()
    }

    const scrollPositions = new Map<string, number>()

    const start = (loc: Location, action: HistoryAction, force = false) => {
      pending.set(true)
      const scrollKey = location.peek().key
      if (
        config.scrollRestoration &&
        typeof window !== "undefined" &&
        action !== "replace"
      ) {
        scrollPositions.set(scrollKey, window.scrollY)
      }
      const fiber = runNavigation(
        navigation(loc, force).pipe(
          Effect.catchCause((cause) => {
            const redirect = redirectOf(cause)
            if (redirect !== undefined) return Effect.succeed(redirect)
            if (Cause.hasInterruptsOnly(cause)) return Effect.failCause(cause)
            return Effect.as(
              Effect.logError("sigil navigation failed", cause),
              undefined,
            )
          }),
        ),
      )
      current = fiber
      fiber.addObserver((exit) => {
        if (current !== fiber) return
        current = undefined
        if (Exit.isSuccess(exit) && exit.value !== undefined) {
          if (exit.value.replace) options.history.replace(exit.value.href)
          else options.history.push(exit.value.href)
          return
        }
        if (
          config.scrollRestoration &&
          typeof window !== "undefined" &&
          typeof window.scrollTo === "function"
        ) {
          const saved =
            action === "pop" ? scrollPositions.get(loc.key) : undefined
          if (loc.hash !== "")
            document.getElementById(loc.hash.slice(1))?.scrollIntoView()
          else if (action !== "replace") window.scrollTo(0, saved ?? 0)
        }
        finish()
      })
    }

    const preloadNow = Effect.fnUntraced(function* (href: string) {
      const url = new URL(href, "http://sigil.local")
      const resolved = resolve({
        pathname: url.pathname,
        search: url.search,
        hash: url.hash,
        href,
        key: "preload",
      })
      if (resolved.notFound) return
      const contexts = yield* runBeforeLoads(resolved, true)
      yield* Effect.forEach(
        resolved.branch,
        (route, i) =>
          Effect.all([
            load(
              route,
              matchId(route, resolved.params, resolved.search),
              {
                params: resolved.params,
                search: resolved.search,
                context: contexts[i]!,
                deps: route.options.loaderDeps?.({ search: resolved.search }),
              },
              true,
            ),
            resolveComponent(pages.get(route)),
          ]),
        { concurrency: "unbounded", discard: true },
      )
    })

    const unlisten = options.history.listen((loc, action) => start(loc, action))
    yield* Effect.addFinalizer(() => Effect.sync(unlisten))
    start(options.history.location(), "replace")

    return {
      location,
      matches,
      pending,
      notFound: notFoundSignal,
      defaults: config,
      navigate: (href, navigateOptions) => {
        if (navigateOptions?.replace === true) options.history.replace(href)
        else options.history.push(href)
      },
      preload: (href) => {
        if (config.preload === false) return
        runPreload(
          href,
          Effect.sleep(config.preloadDelay).pipe(
            Effect.andThen(
              Effect.forkIn(Effect.ignore(preloadNow(href)), scope),
            ),
          ),
          { onlyIfMissing: true },
        )
      },
      cancelPreload: (href) => {
        const timer = FiberMap.getUnsafe(preloads, href)
        if (Option.isSome(timer)) timer.value.interruptUnsafe()
      },
      invalidate: () => {
        cache.clear()
        start(location.peek(), "replace", true)
      },
      back: () => options.history.back(),
      meta: () =>
        matches().flatMap((match) => {
          const meta = match.route.options.meta?.({
            params: match.params,
            data: match.data(),
          })
          return meta === undefined ? [] : [meta]
        }),
      runtime,
      settled: Effect.callback<void>((resume) => {
        if (current === undefined && !pending.peek()) resume(Effect.void)
        else settledWaiters.push(() => resume(Effect.void))
      }),
    } satisfies Router
  }) as Effect.Effect<
    Router,
    never,
    Exclude<PagesServices<Pages>, Scope.Scope> | Scope.Scope
  >
