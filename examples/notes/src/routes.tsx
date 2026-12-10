import { Effect, Option, Schema } from "effect"
import { Link, Outlet, Route, usePending, useRouter } from "sigil/router"
import { Notes } from "./Notes.ts"
import { Session } from "./Session.ts"
import { styles } from "./styles.ts"

/**
 * The route tree. A route with children is a layout; its component renders
 * `<Outlet/>`. Pages that need their route's typed data call `useMatch(route)`
 * and live in `pages/`; they are code-split with `Route.lazy`.
 */

export const rootRoute = Route.root({
  component: () => {
    const pending = usePending()
    const router = useRouter()
    return (
      <div class={styles.app}>
        <div
          role="progressbar"
          aria-label="Loading the next page"
          aria-busy={() => (pending() ? "true" : "false")}
          class={() => (pending() ? styles.progressActive : styles.progress)}
          data-active={() => (pending() ? "true" : "false")}
        />
        <header class={styles.header}>
          <strong>sigil notes</strong>
          <nav class={styles.nav}>
            <Link class={styles.link} to={indexRoute}>
              Home
            </Link>
            <Link class={styles.link} to={notesRoute}>
              Notes
            </Link>
            <Link class={styles.link} to={searchRoute} search={{ q: "s" }}>
              Search
            </Link>
            <Link class={styles.link} to={settingsRoute}>
              Settings
            </Link>
            <Link class={styles.link} to={adminRoute}>
              Admin
            </Link>
          </nav>
          <nav aria-label="Breadcrumb" class={styles.crumbs}>
            {() =>
              router
                .meta()
                .map((meta) => meta.breadcrumb)
                .filter(Boolean)
                .join(" / ")
            }
          </nav>
        </header>
        <main>
          <Outlet />
        </main>
      </div>
    )
  },
  pendingComponent: () => <p class={styles.muted}>Loading…</p>,
  errorComponent: ({ error, reset }) => (
    <div class={styles.error}>
      <p>Something failed: {String(error)}</p>
      <button class={styles.button} onClick={reset}>
        Retry
      </button>
    </div>
  ),
  notFoundComponent: () => <p>Nothing here.</p>,
  meta: () => ({ title: "sigil notes" }),
})

export const indexRoute = Route.make(rootRoute, {
  path: "/",
  component: () => (
    <section>
      <h1>Home</h1>
      <p>
        Hover a link: its route preloads after 50 ms. Note 3 takes 1.6 s, so you
        see the old page for 1 s, then the pending state for at least 500 ms.
        Click another note meanwhile: the slow load is interrupted.
      </p>
    </section>
  ),
})

export const notesRoute = Route.make(rootRoute, {
  path: "notes",
  loader: () => Notes.use((notes) => notes.list("")),
  component: Route.lazy(() => import("./pages/NotesLayout.tsx")),
  meta: () => ({ breadcrumb: "Notes", title: "Notes" }),
})

export const notesIndexRoute = Route.make(notesRoute, {
  path: "/",
  component: () => <p class={styles.muted}>Pick a note.</p>,
})

export const noteRoute = Route.make(notesRoute, {
  path: ":id",
  params: { id: Schema.NumberFromString },
  loader: ({ params }) =>
    Notes.use((notes) => notes.get(params.id)).pipe(
      Effect.catchTag("NoteNotFound", () =>
        Effect.fail(Route.notFound(`No note ${params.id}`)),
      ),
    ),
  component: Route.lazy(() => import("./pages/NotePage.tsx")),
  notFoundComponent: () => <p>That note does not exist.</p>,
  meta: ({ data }) =>
    data === undefined ? {} : { breadcrumb: data.title, title: data.title },
})

export const searchRoute = Route.make(rootRoute, {
  path: "search",
  search: {
    q: Schema.String.pipe(Schema.withDecodingDefaultKey(Effect.succeed(""))),
    page: Schema.Int.pipe(Schema.withDecodingDefaultKey(Effect.succeed(1))),
  },
  loaderDeps: ({ search }) => ({ q: search.q }),
  loader: ({ deps }) => Notes.use((notes) => notes.list(deps.q)),
  staleTime: 10_000,
  component: Route.lazy(() => import("./pages/SearchPage.tsx")),
  meta: () => ({ breadcrumb: "Search", title: "Search" }),
})

export const settingsRoute = Route.make(rootRoute, {
  path: "settings",
  component: Route.lazy(() => import("./pages/SettingsPage.tsx")),
  meta: () => ({ breadcrumb: "Settings", title: "Settings" }),
})

export const loginRoute = Route.make(rootRoute, {
  path: "login",
  search: { redirect: Schema.optional(Schema.String) },
  component: Route.lazy(() => import("./pages/LoginPage.tsx")),
  meta: () => ({ title: "Sign in" }),
})

/** beforeLoad is middleware: it reads a service, and either redirects or adds `user` to the context. */
export const adminRoute = Route.make(rootRoute, {
  path: "admin",
  beforeLoad: Effect.fnUntraced(function* ({ preload }) {
    const session = yield* Session
    const user = session.user()
    if (Option.isNone(user)) {
      if (preload) return yield* Route.notFound()
      return yield* Route.redirect(
        loginRoute.href({ search: { redirect: "/admin" } }),
      )
    }
    return { user: user.value }
  }),
  component: Route.lazy(() => import("./pages/AdminPage.tsx")),
  meta: () => ({ breadcrumb: "Admin", title: "Admin" }),
})
