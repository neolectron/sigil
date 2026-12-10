import { createRouter, useParams } from "@solidjs/router"
import { render } from "@solidjs/web"
import {
  createComponent,
  createContext,
  createRoot,
  createSignal,
  flush,
  useContext,
} from "solid-js"
import { test } from "vitest"
import { observe, record } from "./record.ts"

test("missing service", async () => {
  const Notes = createContext<{ readonly title: string }>()
  let seen: unknown = "unset"
  const observed = await observe(() =>
    createRoot(() => {
      seen = useContext(Notes)?.title
    }),
  )
  record("solid", "missing-service", observed, { shown: String(seen) })
})

test("route data outside its route", async () => {
  let seen: unknown = "unset"
  const Router = createRouter({
    routes: [
      {
        path: "/",
        component: () => {
          seen = useParams<{ id: string }>().id
          return "home"
        },
      },
      { path: "/notes/:id", component: () => "note" },
    ],
  })
  const container = document.createElement("div")
  const observed = await observe(() => {
    render(() => createComponent(Router, {}), container)
    flush()
  })
  record("solid", "outside-route", observed, { shown: String(seen) })
})

test("non-reactive read", async () => {
  const [count, setCount] = createSignal(0)
  const container = document.createElement("div")
  const observed = await observe(() => {
    render(() => {
      const Counter = () => {
        const value = count()
        return String(value)
      }
      return createComponent(Counter, {})
    }, container)
    setCount(1)
    flush()
  })
  record("solid", "non-reactive", observed, {
    updated: container.textContent === "1",
  })
})

test("invalid child", async () => {
  const container = document.createElement("div")
  const observed = await observe(() => {
    render(() => {
      const ul = document.createElement("ul")
      ul.append(document.createElement("div"))
      return ul
    }, container)
  })
  record("solid", "invalid-child", observed)
})
