import { createElement as e, useState } from "react"
import { createRoot } from "react-dom/client"

const Counter = () => {
  const [count, setCount] = useState(0)
  return e(
    "button",
    { onClick: () => setCount((n) => n + 1) },
    "clicked ",
    count,
  )
}

createRoot(document.getElementById("app")!).render(e(Counter))
