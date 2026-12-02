import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, createRouter, toWebHandler } from 'h3'
import { nextWeek, weekMonth } from '../server/utils/calendar.ts'

const directory = mkdtempSync(join(tmpdir(), 'motw-collection-api-'))
process.env.DATA_DIR = directory
process.env.ADMIN_PASSWORD = 'a-test-password-only'
const { db } = await import('../server/utils/store.ts')
const api = (await import('../server/api/[...path].ts')).default
const handle = toWebHandler(createApp().use(createRouter().use('/api/**:path', api)))
after(() => { db.close(); rmSync(directory, { recursive: true, force: true }) })
const base = 'http://localhost'
let cookie = ''
async function call(path: string, body?: any) {
  const headers: Record<string, string> = { host: 'localhost', origin: base, cookie }
  if (body && !(body instanceof FormData)) headers['content-type'] = 'application/json'
  return handle(new Request(`${base}/api/${path}`, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) }))
}
function upload(collectionId: number, title: string) {
  const form = new FormData()
  form.append('collectionId', String(collectionId)); form.append('title', title)
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2koYAAAAASUVORK5CYII=', 'base64')
  form.append('image', new Blob([bytes], { type: 'image/png' }), 'meme.png')
  return form
}

test('same member can upload for next week immediately after voting closes, once per target week', async () => {
  const login = await call('login', { username: 'admin', password: process.env.ADMIN_PASSWORD })
  assert.equal(login.status, 200); cookie = login.headers.get('set-cookie')!.split(';')[0]!
  let dashboard = await (await call('dashboard')).json()
  const initialWeek = dashboard.collectionWeek
  const initialCollection = dashboard.collections.find((c: any) => c.week === initialWeek).id
  assert.equal(initialWeek, dashboard.week)
  assert.equal((await call('memes', upload(initialCollection, 'First round'))).status, 200)
  assert.equal((await call('memes', upload(initialCollection, 'Duplicate'))).status, 409)
  const opened = await call('rounds', { kind: 'MOTW', period: initialWeek })
  assert.equal(opened.status, 200)
  const roundId = (await opened.json()).id
  assert.equal((await call('memes', upload(initialCollection, 'Phase locked during voting'))).status, 409)
  assert.equal((await call('close', { roundId })).status, 200)
  dashboard = await (await call('dashboard')).json()
  assert.equal(dashboard.collectionWeek, nextWeek(initialWeek))
  assert.equal(dashboard.canUpload, true)
  // An old browser form must not silently file a meme under the next week.
  assert.equal((await call('memes', upload(initialCollection, 'Stale form'))).status, 409)
  const nextCollection = dashboard.collections.find((c: any) => c.week === dashboard.collectionWeek).id
  const accepted = await call('memes', upload(nextCollection, 'Next round'))
  assert.equal(accepted.status, 200, await accepted.clone().text())
  dashboard = await (await call('dashboard')).json()
  assert.equal(dashboard.canUpload, false)
  assert.equal(dashboard.memes[0].week, nextWeek(initialWeek))
  assert.equal(dashboard.memes[0].motmMonth, weekMonth(nextWeek(initialWeek)))
  assert.equal(dashboard.memes.length, 2)
  assert.deepEqual(dashboard.rounds[0].memeIds, [dashboard.memes[1].id])
  assert.equal((await call('memes', upload(nextCollection, 'Another duplicate'))).status, 409)
  const next = await call('rounds', { kind: 'MOTW', period: dashboard.collectionWeek })
  assert.equal(next.status, 200)
  dashboard = await (await call('dashboard')).json()
  assert.deepEqual(dashboard.rounds[0].memeIds, [dashboard.memes[0].id])
})
