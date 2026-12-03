import { defineEventHandler, getRouterParam, getMethod, readBody, readMultipartFormData, createError, getHeader, getCookie, deleteCookie, setHeader } from 'h3'
import { randomUUID } from 'node:crypto'
import { writeFile, unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { imageType } from '../utils/image.ts'
import { db, roles, checkPassword, hashPassword, hashToken, publicUser, dataDir, transaction } from '../utils/store.ts'
import { requireUser, session } from '../utils/auth.ts'
import { calendar, weekMonth } from '../utils/calendar.ts'
import { openRound, closeRound, castVote, uploadsLocked, collectionWeek, ensureWeeklyCollection, createCollection, closeCollection, collectionAcceptsUploads } from '../utils/game.ts'
import type { Kind, Role } from '../../shared/types'
function fail(message: string, statusCode = 400): never { throw createError({ statusCode, statusMessage: message }) }
const id = (value: unknown) => { const n = Number(value); if (!Number.isSafeInteger(n) || n < 1) fail('Ungueltige ID.'); return n }
const text = (value: unknown, min: number, max: number) => { if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) fail(`Text muss ${min} bis ${max} Zeichen haben.`); return (value as string).trim() }
const password = (value: unknown) => { if (typeof value !== 'string' || value.length < 12 || value.length > 200) fail('Passwort muss 12 bis 200 Zeichen haben.'); return value as string }
const userRoles = (value: unknown): Role[] => { if (!Array.isArray(value) || !value.length || value.some(r => !roles.includes(r))) fail('Mindestens eine gueltige Rolle waehlen.'); return [...new Set(value as Role[])] }

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'no-store')
  const route = getRouterParam(event, 'path'), method = getMethod(event)
  if (!['GET', 'HEAD'].includes(method)) {
    // Browser fetches carry Origin / Sec-Fetch-Site. Never trust proxy host headers.
    const origin = getHeader(event, 'origin')
    const host = getHeader(event, 'host')
    let sameOrigin = false
    try { sameOrigin = !!origin && new URL(origin).host === host } catch {}
    if (!sameOrigin || getHeader(event, 'sec-fetch-site') === 'cross-site') fail('Ungueltiger Request-Ursprung.', 403)
    const length = Number(getHeader(event, 'content-length') || 0)
    if (length > (route === 'memes' ? 8 * 1024 * 1024 : 16384)) fail('Anfrage zu gross.', 413)
  }
  if (route === 'login' && method === 'POST') {
    const body = await readBody(event)
    const username = text(body?.username, 1, 40), pass = typeof body?.password === 'string' ? body.password : ''
    if (pass.length > 200) fail('Anmeldung fehlgeschlagen.', 401)
    const key = username.toLowerCase(), now = Date.now()
    const attempt = db.prepare('SELECT * FROM login_attempts WHERE key=?').get(key)
    if (attempt && Number(attempt.reset_at) > now && Number(attempt.attempts) >= 10) fail('Zu viele Versuche. Bitte in 15 Minuten erneut versuchen.', 429)
    db.prepare('INSERT INTO login_attempts(key,attempts,reset_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN reset_at<? THEN 1 ELSE attempts+1 END, reset_at=CASE WHEN reset_at<? THEN excluded.reset_at ELSE reset_at END').run(key, now + 900000, now, now)
    const row = db.prepare('SELECT * FROM users WHERE username=?').get(username)
    // Always perform scrypt, even for an unknown account.
    const valid = checkPassword(pass, String(row?.password || '00000000000000000000000000000000:' + '00'.repeat(64)))
    if (!row || !valid) fail('Anmeldung fehlgeschlagen.', 401)
    db.prepare('DELETE FROM login_attempts WHERE key=?').run(key)
    session(event, Number(row.id))
    return publicUser(row)
  }
  const user = requireUser(event)
  if (route === 'logout' && method === 'POST') {
    db.prepare('DELETE FROM sessions WHERE token=?').run(hashToken(getCookie(event, 'motw_session') || ''))
    deleteCookie(event, 'motw_session', { path: '/' }); return { ok: true }
  }
  if (route === 'dashboard' && method === 'GET') {
    const { week, month } = calendar()
    const rounds = db.prepare('SELECT * FROM rounds ORDER BY id DESC').all().map(r => ({
      id: r.id, collectionId: r.collection_id, kind: r.kind, period: r.period, status: r.status,
      memeIds: db.prepare('SELECT meme_id FROM contenders WHERE round_id=?').all(Number(r.id)).map(m => m.meme_id),
      selected: db.prepare("SELECT v.meme_id FROM votes v JOIN memes m ON m.id=v.meme_id WHERE v.round_id=? AND v.user_id=? AND (m.user_id!=v.user_id OR ?='closed')").all(Number(r.id), user.id, String(r.status)).map(m => m.meme_id),
      winners: db.prepare('SELECT meme_id FROM winners WHERE round_id=?').all(Number(r.id)).map(m => m.meme_id),
      authors: r.status === 'closed' ? Object.fromEntries(db.prepare('SELECT m.id,u.username FROM contenders c JOIN memes m ON m.id=c.meme_id JOIN users u ON u.id=m.user_id WHERE c.round_id=?').all(Number(r.id)).map(m => [m.id, m.username])) : {},
      // Hide live totals to keep voting independent.
      counts: r.status === 'closed' ? Object.fromEntries(db.prepare('SELECT meme_id,COUNT(*) AS n FROM votes WHERE round_id=? GROUP BY meme_id').all(Number(r.id)).map(v => [v.meme_id, v.n])) : {}
    }))
    const memes = db.prepare(`SELECT m.id,m.collection_id AS collectionId,c.title AS collectionTitle,c.kind AS collectionKind,m.title,m.image,m.week,m.month,
      CASE WHEN EXISTS (SELECT 1 FROM rounds revealed WHERE revealed.collection_id=m.collection_id AND revealed.status='closed') THEN u.username ELSE NULL END AS author,
      (m.user_id=?) AS isOwn,
      (SELECT COUNT(*) FROM votes v JOIN rounds r ON r.id=v.round_id WHERE v.meme_id=m.id AND r.status='closed' AND r.kind IN ('MOTW','MOTM')) AS votes,
      (SELECT COUNT(*) FROM winners w JOIN rounds r ON r.id=w.round_id WHERE w.meme_id=m.id AND r.kind='MOTW') AS motw,
      (SELECT COUNT(*) FROM winners w JOIN rounds r ON r.id=w.round_id WHERE w.meme_id=m.id AND r.kind='MOTM') AS motm
      FROM memes m JOIN users u ON u.id=m.user_id JOIN collections c ON c.id=m.collection_id ORDER BY m.id DESC`).all(user.id).map(m => ({ ...m, isOwn: !!m.isOwn, ranked: m.collectionKind === 'weekly', motmMonth: m.week ? weekMonth(String(m.week)) : null }))
    const collecting = collectionWeek()
    ensureWeeklyCollection(collecting)
    const collections = db.prepare('SELECT * FROM collections ORDER BY id DESC').all().map(c => ({
      id: c.id, title: c.title, kind: c.kind, week: c.week, status: c.status,
      canUpload: user.roles.includes('member') && collectionAcceptsUploads(c) && !db.prepare('SELECT id FROM memes WHERE user_id=? AND collection_id=?').get(user.id, Number(c.id))
    }))
    const canUpload = collections.find(c => c.kind === 'weekly' && c.week === collecting)?.canUpload || false
    return { user, week, month, collectionWeek: collecting, collections, rounds, memes, canUpload }
  }
  if (route === 'collections' && method === 'POST') {
    requireUser(event, 'memelead')
    const body = await readBody(event)
    if (body?.kind !== 'weekly' && body?.kind !== 'free') fail('Ungueltige Sammelphase.')
    return { id: createCollection(body.kind, text(body.title, 1, 100), body.kind === 'weekly' ? text(body.week, 8, 8) : null, user.id) }
  }
  if (route === 'collections/close' && method === 'POST') {
    requireUser(event, 'memelead'); closeCollection(id((await readBody(event))?.collectionId)); return { ok: true }
  }
  if (route === 'memes' && method === 'POST') {
    requireUser(event, 'member')
    const parts = await readMultipartFormData(event)
    const collectionId = id(parts?.find(p => p.name === 'collectionId')?.data.toString())
    const file = parts?.find(p => p.name === 'image'), title = text(parts?.find(p => p.name === 'title')?.data.toString(), 1, 100)
    if (!file || file.data.length > 6 * 1024 * 1024) fail('Bitte ein Bild mit maximal 6 MB hochladen.', 413)
    const extension = imageType(file.data)
    if (!extension) fail('Bild ungueltig: Nur PNG, JPEG oder WebP erlaubt.')
    const image = file.data
    const filename = `${randomUUID()}.${extension}`, path = resolve(dataDir, 'uploads', filename)
    await writeFile(path, image)
    try {
      transaction(() => {
        const collection = db.prepare('SELECT * FROM collections WHERE id=?').get(collectionId)
        if (!collection) fail('Sammelphase nicht gefunden.', 404)
        if (!collectionAcceptsUploads(collection)) fail('Diese Sammelphase nimmt keine Memes mehr an.', 409)
        if (db.prepare('SELECT id FROM memes WHERE user_id=? AND collection_id=?').get(user.id, collectionId)) fail('Du hast fuer diese Sammelphase bereits ein Meme eingereicht.', 409)
        const week = collection.kind === 'weekly' ? String(collection.week) : null
        db.prepare('INSERT INTO memes(user_id,collection_id,title,image,week,month) VALUES(?,?,?,?,?,?)').run(user.id, collectionId, title, filename, week, week ? weekMonth(week) : null)
      })
    } catch (error) { await unlink(path); throw error }
    return { ok: true }
  }
  if (route === 'rounds' && method === 'POST') {
    requireUser(event, 'memelead')
    const body = await readBody(event)
    if (body?.kind === 'FREE') return { id: openRound('FREE', String(id(body.collectionId)), user.id) }
    if (body?.kind !== 'MOTW' && body?.kind !== 'MOTM') fail('Ungueltiges Voting.')
    return { id: openRound(body.kind as Kind, text(body.period, 7, 8), user.id) }
  }
  if (route === 'close' && method === 'POST') { requireUser(event, 'memelead'); closeRound(id((await readBody(event))?.roundId)); return { ok: true } }
  if (route === 'vote' && method === 'POST') {
    requireUser(event, 'member'); const body = await readBody(event)
    castVote(id(body?.roundId), id(body?.memeId), user.id); return { ok: true }
  }
  if (route === 'users') {
    requireUser(event, 'admin')
    if (method === 'GET') return db.prepare('SELECT * FROM users ORDER BY username').all().map(publicUser)
    if (method === 'POST') {
      const body = await readBody(event)
      const username = text(body?.username, 2, 40), hashed = hashPassword(password(body?.password)), assigned = userRoles(body?.roles)
      if (!/^[\p{L}\p{N}_. -]+$/u.test(username)) fail('Ungueltiger Nutzername.')
      if (db.prepare('SELECT id FROM users WHERE username=?').get(username)) fail('Nutzername bereits vergeben.', 409)
      db.prepare('INSERT INTO users(username,password,roles) VALUES(?,?,?)').run(username, hashed, JSON.stringify(assigned))
      return { ok: true }
    }
    if (method === 'PATCH') {
      const body = await readBody(event), userId = id(body?.id), assigned = userRoles(body?.roles)
      transaction(() => {
        const target = db.prepare('SELECT * FROM users WHERE id=?').get(userId)
        if (!target) fail('Nutzer nicht gefunden.', 404)
        if (JSON.parse(String(target.roles)).includes('admin') && !assigned.includes('admin')) {
          const admins = db.prepare('SELECT * FROM users').all().filter(u => JSON.parse(String(u.roles)).includes('admin'))
          if (admins.length <= 1) fail('Der letzte Admin muss erhalten bleiben.', 409)
        }
        db.prepare('UPDATE users SET roles=? WHERE id=?').run(JSON.stringify(assigned), userId)
        if (body.password) {
          db.prepare('UPDATE users SET password=? WHERE id=?').run(hashPassword(password(body.password)), userId)
          db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId)
        }
      })
      return { ok: true }
    }
  }
  fail('Nicht gefunden.', 404)
})
