import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { initializeSchema } from './schema.ts'
import type { User, Role } from '../../shared/types'

export const dataDir = resolve(process.env.DATA_DIR || '.data')
mkdirSync(resolve(dataDir, 'uploads'), { recursive: true })
export const db = new DatabaseSync(resolve(dataDir, 'memes.sqlite'))
initializeSchema(db, dataDir)
export function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`
}
export function checkPassword(password: string, hash: string) {
  const [salt, key] = hash.split(':')
  return !!salt && !!key && timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(key, 'hex'))
}
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
export function publicUser(row: any): User { return { id: row.id, username: row.username, roles: JSON.parse(row.roles) } }
export function transaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try { const result = fn(); db.exec('COMMIT'); return result } catch (error) { db.exec('ROLLBACK'); throw error }
}
export const roles: Role[] = ['admin', 'memelead', 'member']
if (!(db.prepare('SELECT id FROM users LIMIT 1').get()) && process.env.ADMIN_PASSWORD) {
  if (process.env.ADMIN_PASSWORD.length < 12) throw new Error('ADMIN_PASSWORD muss mindestens 12 Zeichen haben.')
  db.prepare('INSERT INTO users (username,password,roles) VALUES (?,?,?)').run(process.env.ADMIN_USERNAME || 'admin', hashPassword(process.env.ADMIN_PASSWORD), JSON.stringify(roles))
}
