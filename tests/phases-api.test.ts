import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, createRouter, toWebHandler } from 'h3'
import { calendar, nextWeek } from '../server/utils/calendar.ts'

const directory = mkdtempSync(join(tmpdir(), 'motw-phases-'))
process.env.DATA_DIR = directory; process.env.ADMIN_PASSWORD = 'a-test-password-only'
const { db } = await import('../server/utils/store.ts')
const api = (await import('../server/api/[...path].ts')).default
const handle = toWebHandler(createApp().use(createRouter().use('/api/**:path', api)))
after(() => { db.close(); rmSync(directory, { recursive: true, force: true }) })
let cookie = '', voterCookie = ''
async function call(path: string, body?: any, session = cookie) {
  const headers: Record<string,string> = { host: 'localhost', origin: 'http://localhost', cookie: session }
  if (body && !(body instanceof FormData)) headers['content-type'] = 'application/json'
  return handle(new Request(`http://localhost/api/${path}`, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) }))
}
async function ok(path: string, body?: any) {
  const response = await call(path, body)
  assert.equal(response.status, 200, await response.clone().text())
  return response.json()
}
function upload(collectionId?: number) {
  const form = new FormData(); form.append('title', 'A contender')
  if (collectionId !== undefined) form.append('collectionId', String(collectionId))
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2koYAAAAASUVORK5CYII=', 'base64')
  form.append('image', new Blob([bytes], {type:'image/png'}), 'meme.png'); return form
}

test('parallel explicit phases, independent quotas and votes, free collections excluded from ranking', async () => {
  const login = await call('login', {username:'admin',password:process.env.ADMIN_PASSWORD})
  assert.equal(login.status,200); cookie=login.headers.get('set-cookie')!.split(';')[0]!
  await ok('users', {username:'freeonly',password:'a-test-password-only',roles:['member']})
  const memberLogin = await call('login', {username:'freeonly',password:'a-test-password-only'})
  const memberCookie = memberLogin.headers.get('set-cookie')!.split(';')[0]!
  voterCookie = memberCookie
  assert.equal((await call('collections',{kind:'free',title:'Forbidden'},memberCookie)).status,403)
  const initial = await ok('dashboard')
  const a = (await ok('collections',{kind:'free',title:'Side quest A'})).id
  assert.equal((await call('collections',{kind:'free',title:'side QUEST a'})).status,409)
  const b = (await ok('collections',{kind:'free',title:'Side quest B'})).id
  const c = (await ok('collections',{kind:'free',title:'Still collecting'})).id
  const regular = (await ok('collections',{kind:'weekly',title:'Upcoming regular week',week:nextWeek(initial.collectionWeek)})).id
  assert.equal((await call('memes',upload())).status,400) // no implicit phase assignment
  assert.equal((await call('memes',upload(999999))).status,404)
  for(const phase of [a,b,regular]) await ok('memes',upload(phase))
  assert.equal((await call('memes',upload(a))).status,409)
  assert.equal((await call('memes',upload(a),memberCookie)).status,200)
  let dashboard = await ok('dashboard')
  const memeA = dashboard.memes.find((m:any)=>m.collectionId===a && m.isOwn)
  const otherA = dashboard.memes.find((m:any)=>m.collectionId===a && !m.isOwn)
  const memeB = dashboard.memes.find((m:any)=>m.collectionId===b)
  const roundA = (await ok('rounds',{kind:'FREE',collectionId:a})).id
  const roundB = (await ok('rounds',{kind:'FREE',collectionId:b})).id
  assert.notEqual(roundA,roundB)
  assert.equal((await call('memes',upload(a))).status,409)
  assert.equal((await call('collections/close',{collectionId:b})).status,409) // voting uses final close
  await ok('memes',upload(c)) // unrelated collection remains open
  assert.equal((await call('vote',{roundId:roundA,memeId:memeB.id})).status,400)
  await ok('vote',{roundId:roundA,memeId:otherA.id})
  assert.equal((await call('vote',{roundId:roundA,memeId:memeA.id})).status,403)
  await ok('close',{roundId:roundA})
  dashboard=await ok('dashboard')
  const free = dashboard.memes.find((m:any)=>m.id===otherA.id)
  assert.equal(free.week,null); assert.equal(free.motmMonth,null); assert.equal(free.ranked,false)
  assert.deepEqual([free.votes,free.motw,free.motm],[0,0,0])
  assert.equal(dashboard.memes.filter((m:any)=>m.ranked).some((m:any)=>m.author==='freeonly'),false)
  const results=dashboard.rounds.find((r:any)=>r.id===roundA)
  assert.deepEqual(results.winners,[otherA.id]); assert.equal(results.counts[otherA.id],1)
  assert.equal(dashboard.rounds.find((r:any)=>r.id===roundB).status,'open')
  assert.equal(dashboard.collectionWeek,initial.collectionWeek) // free voting never advances MOTW
  await ok('collections/close',{collectionId:c})
  assert.equal((await call('memes',upload(c))).status,409)
  assert.equal((await call('collections/close',{collectionId:regular})).status,409)
})

test('past months can be opened and rated concurrently; archived weeks keep their contenders', async () => {
  const current = new Date(`${calendar().month}-01T12:00:00Z`)
  const rounds: Array<{id:number;memeId:number;phaseId:number}> = []
  for(const offset of [1,2]) {
    const date=new Date(current); date.setUTCMonth(date.getUTCMonth()-offset)
    const month=date.toISOString().slice(0,7)
    date.setUTCDate(1 + ((8-date.getUTCDay())%7)) // first Monday in the target month
    const week=calendar(date,'UTC').week
    const phaseId=(await ok('collections',{kind:'weekly',title:`Archived ${week}`,week})).id
    await ok('memes',upload(phaseId))
    const dashboard=await ok('dashboard')
    const memeId=dashboard.memes.find((m:any)=>m.collectionId===phaseId).id
    const weekly=(await ok('rounds',{kind:'MOTW',period:week})).id
    assert.equal((await call('vote',{roundId:weekly,memeId},voterCookie)).status,200); await ok('close',{roundId:weekly})
    const monthly=(await ok('rounds',{kind:'MOTM',period:month})).id
    rounds.push({id:monthly,memeId,phaseId})
  }
  let dashboard=await ok('dashboard')
  assert.equal(dashboard.rounds.filter((r:any)=>r.kind==='MOTM'&&r.status==='open').length,2)
  for(const record of rounds) {
    assert.equal((await call('vote',{roundId:record.id,memeId:record.memeId},voterCookie)).status,200)
    assert.equal(dashboard.collections.find((c:any)=>c.id===record.phaseId).status,'closed')
    const archived=dashboard.rounds.find((r:any)=>r.collectionId===record.phaseId)
    assert.deepEqual(archived.memeIds,[record.memeId]); assert.equal(archived.status,'closed')
    await ok('close',{roundId:record.id})
  }
  dashboard=await ok('dashboard')
  for(const record of rounds) assert.equal(dashboard.memes.find((m:any)=>m.id===record.memeId).motm,1)
})
