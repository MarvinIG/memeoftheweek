import { createError, getCookie, setCookie, type H3Event } from 'h3'
import { randomBytes } from 'node:crypto'
import { db, hashToken, publicUser } from './store.ts'
import type { Role, User } from '../../shared/types'
export function requireUser(event: H3Event, role?: Role): User {
  const token = getCookie(event, 'motw_session')
  const row = token && db.prepare('SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id WHERE token=? AND expires>?').get(hashToken(token), Date.now())
  if (!row) throw createError({ statusCode: 401, statusMessage: 'Bitte anmelden.' })
  const user = publicUser(row)
  if (role && !user.roles.includes(role)) throw createError({ statusCode: 403, statusMessage: 'Diese Rolle fehlt dir.' })
  return user
}
export function session(event: H3Event, id: number) {
  db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now())
  const token = randomBytes(32).toString('hex')
  db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(hashToken(token), id, Date.now() + 7 * 86400000)
  setCookie(event, 'motw_session', token, { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', path: '/', maxAge: 7 * 86400 })
}
