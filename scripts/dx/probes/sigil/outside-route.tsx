import { Route } from "sigil/router"
import { NotePage } from "../../apps/sigil/NotePage.tsx"
import { indexRoute } from "../../apps/sigil/routes.tsx"

export const page = Route.page(indexRoute, NotePage)
