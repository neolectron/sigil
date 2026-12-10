import { Link } from "@tanstack/react-router"
import "../../apps/react/routes.tsx"

export const Nav = () => (
  <Link to="/note/$id" params={{ id: "1" }}>
    Note
  </Link>
)
