/**
 * Talks to the optional PostgreSQL server (app/server). When the site is served by that
 * server, `/api/health` answers and the app keeps its data there; otherwise (plain static
 * hosting) everything stays in the browser.
 */

const BASE: string = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? ""
const TOKEN_KEY = "odn-token"

export interface BackendInfo {
  enabled: boolean
  /** Payment provider configured on the server ("asaas"), if any. */
  gateway: string | null
  /** The server can connect users to Google Calendar. */
  google: boolean
}

export const backend: BackendInfo = { enabled: false, gateway: null, google: false }

export class ApiError extends Error {
  status: number
  constructor(status: number, msg: string) {
    super(msg)
    this.status = status
  }
}

function readToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

let token: string | null = typeof window === "undefined" ? null : readToken()

export function hasToken() {
  return !!token
}

export function setToken(t: string | null, remember = true) {
  token = t
  try {
    sessionStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(TOKEN_KEY)
    if (t) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t)
  } catch {
    /* storage blocked */
  }
}

/** Asks the host whether our server is behind it. Resolves quickly on static hosting. */
export async function detectBackend(timeoutMs = 2500): Promise<boolean> {
  if (typeof window === "undefined") return false
  const ctrl = new AbortController()
  const t = window.setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const r = await fetch(BASE + "/api/health", { cache: "no-store", signal: ctrl.signal })
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return false
    const j = (await r.json()) as { app?: string; gateway?: string | null; google?: boolean }
    if (j.app !== "claudete") return false
    backend.enabled = true
    backend.gateway = j.gateway ?? null
    backend.google = j.google ?? false
    return true
  } catch {
    return false
  } finally {
    window.clearTimeout(t)
  }
}

export async function api<T = unknown>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers["content-type"] = "application/json"
  if (token) headers.authorization = "Bearer " + token
  const r = await fetch(BASE + "/api" + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await r.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!r.ok) {
    const fromServer = data && typeof data === "object" && "msg" in data ? String((data as { msg: unknown }).msg) : ""
    throw new ApiError(r.status, fromServer || `Erro ${r.status} no servidor.`)
  }
  return data as T
}
