import { h, renderUnsafe } from "sigil/dom"
import { History, Outlet, Route, Router, RouterView } from "sigil/router"

const root = Route.root({ component: () => h.div(Outlet()) })
Route.make(root, { path: "/", component: () => h.p("home") })
const router = Router.make({ root, history: History.browser() })
renderUnsafe(RouterView({ router }), document.body)
