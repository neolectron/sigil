import { Link } from "sigil/router"
import { noteRoute } from "../../apps/sigil/routes.tsx"

export const Nav = () => (
  <Link to={notRoute} params={{ id: 1 }}>
    Note
  </Link>
)
void noteRoute
