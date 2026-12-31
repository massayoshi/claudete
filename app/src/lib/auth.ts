import { useSyncExternalStore } from "react"
import { api, ApiError, hasToken, setToken } from "./api"
import {
  applyRemoteItem,
  setAuditUser,
  applyRemoteSnapshot,
  enterRemoteMode,
  getDB,
  hashPassword,
  isRemote,
  uid,
  updateDB,
  type DB,
  type Usuario,
} from "./db"
import { flushSync } from "./sync"

/**
 * Sign-in. Without the server, users live in browser storage. With the server
 * (see app/server), the browser sends a SHA-256 of the password and the server
 * keeps only a bcrypt of that; sessions are random tokens.
 */

const SESSION_KEY = "odn-session"
const REMEMBER_KEY = "odn-remember"

type Session = { userId: string } | null

let session: Session = typeof window === "undefined" ? null : readSession()
const listeners = new Set<() => void>()

function readSession(): Session {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY) ?? localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

function saveSession(s: Session, lembrar: boolean, login?: string) {
  session = s
  sessionStorage.removeItem(SESSION_KEY)
  localStorage.removeItem(SESSION_KEY)
  if (s) {
    const json = JSON.stringify(s)
    if (lembrar) localStorage.setItem(SESSION_KEY, json)
    else sessionStorage.setItem(SESSION_KEY, json)
  }
  if (login !== undefined) {
    if (lembrar) localStorage.setItem(REMEMBER_KEY, JSON.stringify({ login }))
    else localStorage.removeItem(REMEMBER_KEY)
  }
  emit()
}

function emit() {
  listeners.forEach((l) => l())
}

export function useSession(): Session {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => session,
    () => session,
  )
}

export function currentUser(): Usuario | undefined {
  if (!session) return undefined
  return getDB().usuarios.find((u) => u.id === session!.userId)
}

export function getRemembered(): { login: string } | null {
  try {
    const raw = localStorage.getItem(REMEMBER_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/** With the server: reload the data for a saved session at startup. */
export async function restoreRemoteSession() {
  if (!session || !hasToken()) {
    session = null
    return
  }
  try {
    applyRemoteSnapshot(await api<Partial<DB>>("GET", "/data"))
  } catch {
    setToken(null)
    session = null
    sessionStorage.removeItem(SESSION_KEY)
    localStorage.removeItem(SESSION_KEY)
  }
}

export type LoginResult = { ok: true; user: Usuario } | { ok: false; msg: string }

type AuthResponse = { token: string; userId: string; data: Partial<DB> }

function errMsg(e: unknown) {
  return e instanceof ApiError ? e.message : "Sem conexão com o servidor."
}

export async function login(loginStr: string, senha: string, lembrar: boolean): Promise<LoginResult> {
  const l = loginStr.trim().toLowerCase()
  if (!l || !senha) return { ok: false, msg: "Informe o login e a senha." }
  const hash = await hashPassword(senha)

  if (isRemote()) {
    try {
      const r = await api<AuthResponse>("POST", "/auth/login", { login: l, senhaHash: hash })
      setToken(r.token, lembrar)
      applyRemoteSnapshot(r.data)
      const user = getDB().usuarios.find((u) => u.id === r.userId)!
      saveSession({ userId: r.userId }, lembrar, user.login)
      return { ok: true, user }
    } catch (e) {
      return { ok: false, msg: errMsg(e) }
    }
  }

  const user = getDB().usuarios.find((u) => u.login.toLowerCase() === l)
  if (!user || user.senhaHash !== hash) return { ok: false, msg: "Login ou senha inválidos." }
  saveSession({ userId: user.id }, lembrar, user.login)
  return { ok: true, user }
}

export function logout() {
  if (isRemote()) {
    api("POST", "/auth/logout").catch(() => {})
    setToken(null)
    enterRemoteMode()
  }
  saveSession(null, false)
}

export interface Cadastro {
  nome: string
  login: string
  senha: string
  clinica?: string
  documento?: string
  telefone?: string
}

export async function register(c: Cadastro): Promise<LoginResult> {
  const l = c.login.trim().toLowerCase()
  const senhaHash = await hashPassword(c.senha)

  if (isRemote()) {
    try {
      const r = await api<AuthResponse>("POST", "/auth/register", { ...c, login: l, senha: undefined, senhaHash })
      // Registration signs the person out again; they log in with the new account.
      return { ok: true, user: { id: r.userId, nome: c.nome, login: l, senhaHash: "", admin: true } }
    } catch (e) {
      return { ok: false, msg: errMsg(e) }
    }
  }

  if (getDB().usuarios.some((u) => u.login.toLowerCase() === l)) {
    return { ok: false, msg: "Já existe um usuário com este e-mail." }
  }
  const user: Usuario = { id: uid(), nome: c.nome.trim(), login: l, senhaHash, admin: true }
  updateDB((db) => ({
    ...db,
    usuarios: [...db.usuarios, user],
    conta: {
      ...db.conta,
      nomeClinica: c.clinica?.trim() || db.conta.nomeClinica,
      documento: c.documento || db.conta.documento,
      telefone: c.telefone || db.conta.telefone,
    },
  }))
  return { ok: true, user }
}

export type ResetResult = { ok: true; temp: string } | { ok: false; msg: string }

/** Without the server: generates a temporary password shown on screen. With it: an administrator must reset it. */
export async function resetPassword(loginStr: string): Promise<ResetResult> {
  if (isRemote()) {
    return {
      ok: false,
      msg: "Peça a um administrador da clínica para gerar uma senha temporária em Opções da conta → Usuários.",
    }
  }
  const l = loginStr.trim().toLowerCase()
  const user = getDB().usuarios.find((u) => u.login.toLowerCase() === l)
  if (!user) return { ok: false, msg: "Nenhum usuário encontrado com este login." }
  const temp = Math.random().toString(36).slice(2, 8).toUpperCase()
  const hash = await hashPassword(temp)
  updateDB((db) => ({
    ...db,
    usuarios: db.usuarios.map((u) => (u.id === user.id ? { ...u, senhaHash: hash, senhaTemporaria: true } : u)),
  }))
  return { ok: true, temp }
}

export async function changePassword(userId: string, atual: string | null, nova: string): Promise<LoginResult> {
  const user = getDB().usuarios.find((u) => u.id === userId)
  if (!user) return { ok: false, msg: "Usuário não encontrado." }
  if (nova.length < 6) return { ok: false, msg: "A nova senha deve ter pelo menos 6 caracteres." }

  if (isRemote()) {
    try {
      await flushSync()
      await api("POST", "/auth/password", {
        atual: atual === null ? null : await hashPassword(atual),
        nova: await hashPassword(nova),
      })
      const next = { ...user, senhaTemporaria: false }
      applyRemoteItem("usuarios", next)
      return { ok: true, user: next }
    } catch (e) {
      return { ok: false, msg: errMsg(e) }
    }
  }

  if (atual !== null && (await hashPassword(atual)) !== user.senhaHash) {
    return { ok: false, msg: "A senha atual não confere." }
  }
  const hash = await hashPassword(nova)
  const next = { ...user, senhaHash: hash, senhaTemporaria: false }
  updateDB((db) => ({ ...db, usuarios: db.usuarios.map((u) => (u.id === userId ? next : u)) }))
  return { ok: true, user: next }
}

// Changes are logged in the audit trail under the signed-in user's name.
setAuditUser(() => currentUser()?.nome ?? "")
