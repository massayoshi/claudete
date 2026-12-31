import { useSyncExternalStore } from "react"

/** Tiny hash router: "#/app/pacientes/abc" -> "/app/pacientes/abc". Works from any static host. */

function getPath(): string {
  if (typeof window === "undefined") return "/"
  const h = window.location.hash.replace(/^#/, "")
  return h || "/"
}

function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb)
  return () => window.removeEventListener("hashchange", cb)
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, getPath, getPath)
}

export function navigate(path: string) {
  if (getPath() === path) return
  window.location.hash = path
}

/** Builds an href for links: href("/app/agenda") -> "#/app/agenda". */
export function href(path: string) {
  return "#" + path
}

/** Splits the current path into segments after "/app". */
export function appSegments(path: string): string[] {
  return path.split("?")[0].replace(/^\/app\/?/, "").split("/").filter(Boolean)
}

/** Query params after "?" in the hash, e.g. "#/app/agenda?data=2026-01-01". */
export function useQuery(): URLSearchParams {
  const p = usePath()
  const i = p.indexOf("?")
  return new URLSearchParams(i >= 0 ? p.slice(i + 1) : "")
}
