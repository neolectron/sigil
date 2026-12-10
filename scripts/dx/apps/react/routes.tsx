import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
} from "@tanstack/react-router"
import { getNote } from "./notes.ts"
import { NotePage } from "./NotePage.tsx"

export const rootRoute = createRootRoute({
  component: () => (
    <main>
      <Link to="/notes/$id" params={{ id: "1" }}>
        Note 1
      </Link>
      <Outlet />
    </main>
  ),
})

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: () => <p>Home</p>,
})

export const noteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/notes/$id",
  loader: ({ params }) => getNote(Number(params.id)),
  component: NotePage,
})

export const router = createRouter({
  routeTree: rootRoute.addChildren([indexRoute, noteRoute]),
})

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}
