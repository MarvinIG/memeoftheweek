import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import type { User, Role } from '../../shared/types'

export const dataDir = resolve(process.env.DATA_DIR || '.data')
mkdirSync(resolve(dataDir, 'uploads'), { recursive: true })
export const db = new DatabaseSync(resolve(dataDir, 'memes.sqlite'))
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, password TEXT NOT NULL, roles TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS login_attempts (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, reset_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS memes (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, image TEXT NOT NULL, week TEXT NOT NULL, month TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, week));
  CREATE TABLE IF NOT EXISTS rounds (id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('MOTW','MOTM')), period TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', opened_by INTEGER NOT NULL REFERENCES users(id), closed_at TEXT, UNIQUE(kind, period));
  CREATE UNIQUE INDEX IF NOT EXISTS one_open_per_kind ON rounds(kind) WHERE status = 'open';
  CREATE TABLE IF NOT EXISTS contenders (round_id INTEGER NOT NULL REFERENCES rounds(id), meme_id INTEGER NOT NULL REFERENCES memes(id), PRIMARY KEY(round_id, meme_id));
  CREATE TABLE IF NOT EXISTS votes (round_id INTEGER NOT NULL, meme_id INTEGER NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), PRIMARY KEY(round_id,meme_id,user_id), FOREIGN KEY(round_id,meme_id) REFERENCES contenders(round_id,meme_id));
  CREATE TABLE IF NOT EXISTS winners (round_id INTEGER NOT NULL, meme_id INTEGER NOT NULL, PRIMARY KEY(round_id,meme_id), FOREIGN KEY(round_id,meme_id) REFERENCES contenders(round_id,meme_id));
`)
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
