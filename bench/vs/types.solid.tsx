/** @jsxImportSource @solidjs/web */
/**
 * The type safety probes of types.ts for Solid 2 + @solidjs/router, in Solid's
 * JSX. A caught mistake carries `@ts-expect-error`; a line without it
 * compiles. Nothing here runs.
 */
import { createContext, useContext } from "solid-js"
import { paths } from "./router.solid.tsx"

export const probes = () => (
  <>
    {/* A `div` inside a `ul`: compiles. */}
    <ul>
      <div>x</div>
    </ul>
    {/* Text inside an `input`: compiles. */}
    <input>x</input>
  </>
)

export const routeProbes = () => {
  // A missing route param.
  // @ts-expect-error Solid: `paths.items` takes the `id`
  paths.items()
  // Solid: compiles. An unbound path node still coerces to a string href.
  const unbound = <a href={paths.items}>x</a>
  // A param of the wrong type.
  // @ts-expect-error Solid: the `int` filter types `id` as a number
  paths.items("x")
  // A search param of the wrong type.
  // @ts-expect-error Solid: the search schema's input types `tab` as a string
  paths.items(1, { tab: 1 })
  // A route that does not exist.
  // @ts-expect-error Solid: no segment `nope`
  paths.nope()
  return unbound
}

// A dependency the app never provides: compiles; `useContext` throws
// `ContextNotFoundError` when the view is built.
const Notes = createContext<{ readonly count: number }>()
const NotesCount = () => <p>{useContext(Notes).count}</p>
export const mountProbe = () => <NotesCount />
