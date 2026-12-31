import type { DB, Usuario } from "./db"

/** Screens every signed-in user can open, whatever their profile. */
export const MODULOS_SEMPRE_LIBERADOS = ["dashboard", "preferencias", "alterar-senha"] as const

/**
 * Whether a user may open a menu module.
 * Admins, users without a profile and users whose profile was deleted see everything
 * (so accounts created before profiles existed keep working).
 */
export function podeAbrir(db: DB, user: Usuario, moduloId: string): boolean {
  if (user.admin) return true
  if ((MODULOS_SEMPRE_LIBERADOS as readonly string[]).includes(moduloId)) return true
  if (!user.perfilId) return true
  const perfil = db.perfis.find((p) => p.id === user.perfilId)
  if (!perfil) return true
  return perfil.modulos.includes(moduloId)
}
