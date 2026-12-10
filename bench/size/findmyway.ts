import * as FindMyWay from "effect/http/FindMyWay"

const router = FindMyWay.make<string>({ caseSensitive: true })
router.on("GET", "/", "home")
router.on("GET", "/notes/:id", "note")
document.body.textContent = JSON.stringify(
  router.find("GET", location.pathname),
)
