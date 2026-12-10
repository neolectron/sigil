import { Effect } from "effect"
import { h, render } from "sigil/dom"
import { History, Outlet, Route, Router, RouterView } from "sigil/router"

const root = Route.root()
const home = Route.make(root, { path: "/" })
Effect.gen(function* () {
  const router = yield* Router.make({
    root,
    history: History.browser(),
    pages: [
      Route.page(root, () => h.div(Outlet())),
      Route.page(home, () => h.p("home")),
    ],
  })
  yield* render(RouterView({ router }), document.body)
}).pipe(Effect.scoped, Effect.runFork)
