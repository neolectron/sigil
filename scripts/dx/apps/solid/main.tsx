import { render } from "@solidjs/web"
import { Router, paths } from "./routes.tsx"

render(
  () => (
    <Router>
      {(props) => (
        <main>
          <a href={paths.notes("1")}>Note 1</a>
          {props.children}
        </main>
      )}
    </Router>
  ),
  document.getElementById("app")!,
)
