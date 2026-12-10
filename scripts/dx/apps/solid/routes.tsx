import { createRouter, defineRoute } from "@solidjs/router"
import { NotePage } from "./NotePage.tsx"

export const noteRoute = defineRoute({
  path: "/notes/:id",
  component: NotePage,
})

export const Router = createRouter({
  routes: [{ path: "/", component: () => <p>Home</p> }, noteRoute],
})

export const { paths } = Router
