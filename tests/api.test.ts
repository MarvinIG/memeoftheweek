import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { createApp, createRouter, toWebHandler } from 'h3'

const dir = mkdtempSync(join(tmpdir(), 'motw-api-'))
const password = randomBytes(18).toString('hex')
process.env.DATA_DIR = dir
process.env.ADMIN_USERNAME = 'admin'
process.env.ADMIN_PASSWORD = password
const { db } = await import('../server/utils/store.ts')
const api = (await import('../server/api/[...path].ts')).default
const media = (await import('../server/routes/media/[file].get.ts')).default
const router = createRouter().use('/api/**:path', api).get('/media/:file', media)
const handle = toWebHandler(createApp({ debug: false }).use(router))
const base = 'http://localhost'
async function fetch(input: string, init?: RequestInit) {
  const headers = new Headers(init?.headers)
  headers.set('host', 'localhost')
  return handle(new Request(input, { ...init, headers }))
}
after(() => { db.close(); rmSync(dir, { recursive: true, force: true }) })
async function call(path: string, body?: any, cookie = '', method = 'POST', origin = base) {
  const headers: Record<string, string> = { origin, cookie }
  if (body && !(body instanceof FormData)) headers['content-type'] = 'application/json'
  return fetch(`${base}/api/${path}`, { method, headers, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) })
}
async function login(username: string, pass = password) {
  const res = await call('login', { username, password: pass }); assert.equal(res.status, 200, await res.clone().text())
  return res.headers.get('set-cookie')!.split(';')[0]!
}
let collectionId = 0
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2koYAAAAASUVORK5CYII=', 'base64')
function upload(title: string, bytes=png) { const form = new FormData(); form.append('collectionId', String(collectionId)); form.append('title', title); form.append('image', new Blob([bytes], { type: 'image/png' }), 'test.png'); return form }

test('full HTTP flow: roles, private uploads, voting, results, logout', async () => {
  assert.equal((await fetch(`${base}/api/dashboard`)).status, 401)
  assert.equal((await call('login', { username:'admin', password }, '', 'POST', 'https://other.invalid')).status, 403)
  const admin = await login('admin')
  assert.equal((await call('users', { username:'member', password, roles:['member'] }, admin)).status, 200)
  assert.equal((await call('users', { username:'lead', password, roles:['memelead'] }, admin)).status, 200)
  assert.equal((await call('users', { username:'member2', password, roles:['member'] }, admin)).status, 200)
  const member = await login('member'), member2 = await login('member2'), lead = await login('lead')
  const initial = await (await call('dashboard', undefined, member, 'GET')).json()
  collectionId = initial.collections.find((c: any) => c.week === initial.collectionWeek).id
  assert.equal((await call('users', undefined, member, 'GET')).status, 403)
  assert.equal((await call('memes', upload('Lead must not upload'), lead)).status, 403)
  assert.equal((await call('memes', upload('Fake SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), member)).status, 400)
  assert.equal((await call('memes', upload('First meme'), member)).status, 200)
  assert.equal((await call('memes', upload('Duplicate week'), member)).status, 409)
  assert.equal((await call('memes', upload('Second meme'), member2)).status, 200)
  let dashboard = await (await call('dashboard', undefined, member, 'GET')).json()
  assert.equal(dashboard.canUpload, false)
  const meme = dashboard.memes[0]
  assert.equal((await fetch(`${base}/media/${meme.image}`)).status, 401)
  assert.equal((await fetch(`${base}/media/${meme.image}`, {headers:{cookie:member}})).headers.get('content-type'), 'image/png')
  assert.equal((await call('rounds', {kind:'MOTW', period:dashboard.week}, member)).status, 403)
  assert.equal((await call('vote', { roundId:999, memeId:meme.id }, member)).status, 409)
  const opened = await call('rounds', {kind:'MOTW', period:dashboard.week}, lead)
  assert.equal(opened.status, 200, await opened.clone().text())
  const round = (await opened.json()).id
  assert.equal((await call('vote', {roundId:round,memeId:meme.id}, lead)).status, 403)
  assert.equal((await call('vote', {roundId:round,memeId:meme.id}, member)).status, 200)
  assert.equal((await call('vote', {roundId:round,memeId:dashboard.memes[1].id}, member)).status, 403)
  dashboard = await (await call('dashboard', undefined, member, 'GET')).json()
  assert.deepEqual(dashboard.rounds[0].counts, {})
  assert.equal(dashboard.memes[0].votes, 0)
  assert.equal((await call('rounds', {kind:'MOTM', period:meme.motmMonth}, lead)).status, 409)
  assert.equal((await call('close', {roundId:round}, member)).status, 403)
  assert.equal((await call('close', {roundId:round}, lead)).status, 200)
  assert.equal((await call('vote', {roundId:round,memeId:meme.id}, member2)).status, 409)
  dashboard = await (await call('dashboard', undefined, member, 'GET')).json()
  assert.deepEqual(dashboard.rounds[0].winners, [meme.id])
  assert.equal(dashboard.memes[0].motw, 1)
  assert.equal(dashboard.memes[0].votes, 1)
  const monthly = await call('rounds', {kind:'MOTM', period:meme.motmMonth}, lead)
  assert.equal(monthly.status, 200, await monthly.clone().text())
  const monthlyId = (await monthly.json()).id
  dashboard = await (await call('dashboard', undefined, member, 'GET')).json()
  assert.deepEqual(dashboard.rounds.find((r: any) => r.id === monthlyId).memeIds, [meme.id])
  assert.equal((await call('vote', {roundId:monthlyId, memeId:dashboard.memes[1].id}, member)).status, 400)
  assert.equal((await call('vote', {roundId:monthlyId, memeId:meme.id}, member)).status, 200)
  assert.equal((await call('close', {roundId:monthlyId}, lead)).status, 200)
  const accounts = await (await call('users', undefined, admin, 'GET')).json()
  const adminId = accounts.find((u: any) => u.username === 'admin').id
  assert.equal((await call('users', {id:adminId, roles:['member']}, admin, 'PATCH')).status, 409)
  // Roles change immediately for existing sessions.
  const memberId = accounts.find((u: any) => u.username === 'member').id
  assert.equal((await call('users', {id:memberId, roles:['memelead']}, admin, 'PATCH')).status, 200)
  dashboard = await (await call('dashboard', undefined, member, 'GET')).json()
  assert.deepEqual(dashboard.user.roles, ['memelead'])
  const member2Id = accounts.find((u: any) => u.username === 'member2').id
  assert.equal((await call('users', { id: member2Id, roles: ['member'], password: 'a-new-password-for-testing' }, admin, 'PATCH')).status, 200)
  assert.equal((await call('dashboard', undefined, member2, 'GET')).status, 401)
  const renewed = await login('member2', 'a-new-password-for-testing')
  assert.equal((await call('dashboard', undefined, renewed, 'GET')).status, 200)
  for (let n = 0; n < 10; n++) assert.equal((await call('login', { username: 'unknown', password: 'wrong' })).status, 401)
  assert.equal((await call('login', { username: 'unknown', password: 'wrong' })).status, 429)
  assert.equal((await call('logout', {}, member)).status, 200)
  assert.equal((await call('dashboard', undefined, member, 'GET')).status, 401)
})
