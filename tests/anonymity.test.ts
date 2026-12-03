import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, createRouter, toWebHandler } from 'h3'

const directory=mkdtempSync(join(tmpdir(),'motw-anonymous-'))
process.env.DATA_DIR=directory; process.env.ADMIN_PASSWORD='a-test-password-only'
const {db}=await import('../server/utils/store.ts')
const api=(await import('../server/api/[...path].ts')).default
const handle=toWebHandler(createApp().use(createRouter().use('/api/**:path',api)))
after(()=>{db.close();rmSync(directory,{recursive:true,force:true})})
let admin='',alice='',bob='',weeklyId=0,aliceMeme=0,bobMeme=0,month=''
async function request(path:string,body?:any,cookie=admin) {
  const headers:Record<string,string>={host:'localhost',origin:'http://localhost',cookie}
  if(body && !(body instanceof FormData)) headers['content-type']='application/json'
  return handle(new Request(`http://localhost/api/${path}`,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body)}))
}
async function ok(path:string,body?:any,cookie=admin) {
  const response=await request(path,body,cookie)
  assert.equal(response.status,200,await response.clone().text());return response.json()
}
async function login(username:string) {
  const response=await request('login',{username,password:'a-test-password-only'},'')
  assert.equal(response.status,200);return response.headers.get('set-cookie')!.split(';')[0]!
}
async function upload(collectionId:number,cookie:string,title:string) {
  const form=new FormData();form.append('collectionId',String(collectionId));form.append('title',title)
  form.append('image',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2koYAAAAASUVORK5CYII=', 'base64')],{type:'image/png'}),'meme.png')
  await ok('memes',form,cookie)
}

test('API conceals submitters while collecting and voting, then reveals all contenders after completion',async()=>{
  admin=await login('admin')
  for(const username of ['AliceSecret','BobSecret']) await ok('users',{username,password:'a-test-password-only',roles:['member']})
  alice=await login('AliceSecret');bob=await login('BobSecret')
  const initial=await ok('dashboard'),phase=initial.collections.find((c:any)=>c.week===initial.collectionWeek)
  await upload(phase.id,alice,'One');await upload(phase.id,bob,'Two')
  let dashboard=await ok('dashboard')
  aliceMeme=dashboard.memes.find((m:any)=>m.title==='One').id;bobMeme=dashboard.memes.find((m:any)=>m.title==='Two').id
  month=dashboard.memes[0].motmMonth
  for(const m of dashboard.memes){assert.equal(m.author,null);assert.equal(m.isOwn,false);assert.equal('user_id' in m,false)}
  assert.equal(JSON.stringify(dashboard).includes('AliceSecret'),false)
  assert.equal(JSON.stringify(dashboard).includes('BobSecret'),false)
  const own=await ok('dashboard',undefined,alice)
  assert.equal(own.memes.find((m:any)=>m.id===aliceMeme).isOwn,true)
  assert.equal(own.memes.find((m:any)=>m.id===aliceMeme).author,null)
  weeklyId=(await ok('rounds',{kind:'MOTW',period:phase.week})).id
  dashboard=await ok('dashboard');assert.deepEqual(dashboard.rounds[0].authors,{})
  assert.equal((await request('vote',{roundId:weeklyId,memeId:aliceMeme},alice)).status,403)
  assert.equal((await request('vote',{roundId:weeklyId,memeId:bobMeme},bob)).status,403)
  await ok('vote',{roundId:weeklyId,memeId:bobMeme},alice)
  await ok('vote',{roundId:weeklyId,memeId:aliceMeme},bob)
  dashboard=await ok('dashboard');assert.ok(dashboard.memes.every((m:any)=>m.author===null))
  await ok('close',{roundId:weeklyId})
  dashboard=await ok('dashboard')
  assert.equal(dashboard.memes.find((m:any)=>m.id===aliceMeme).author,'AliceSecret')
  assert.deepEqual(dashboard.rounds.find((r:any)=>r.id===weeklyId).authors,{[aliceMeme]:'AliceSecret',[bobMeme]:'BobSecret'})
})

test('MOTM keeps its attribution map hidden until closure and also rejects self-voting',async()=>{
  const monthly=(await ok('rounds',{kind:'MOTM',period:month})).id
  let dashboard=await ok('dashboard');assert.deepEqual(dashboard.rounds.find((r:any)=>r.id===monthly).authors,{})
  // Earlier MOTW results remain published independently of the monthly voting.
  assert.equal(dashboard.rounds.find((r:any)=>r.id===weeklyId).authors[aliceMeme],'AliceSecret')
  assert.equal((await request('vote',{roundId:monthly,memeId:aliceMeme},alice)).status,403)
  await ok('vote',{roundId:monthly,memeId:bobMeme},alice)
  await ok('close',{roundId:monthly})
  dashboard=await ok('dashboard');assert.equal(dashboard.rounds.find((r:any)=>r.id===monthly).authors[bobMeme],'BobSecret')
})

test('free votes reject own memes and exclude legacy self-votes from ballot capacity and results',async()=>{
  const phase=(await ok('collections',{kind:'free',title:'Private before voting'})).id
  await upload(phase,alice,'Free One');await upload(phase,bob,'Free Two')
  let dashboard=await ok('dashboard')
  const one=dashboard.memes.find((m:any)=>m.title==='Free One'),two=dashboard.memes.find((m:any)=>m.title==='Free Two')
  assert.equal(one.author,null);assert.equal(two.author,null)
  const round=(await ok('rounds',{kind:'FREE',collectionId:phase})).id
  const aliceId=Number(db.prepare("SELECT id FROM users WHERE username='AliceSecret'").get()!.id)
  db.prepare('INSERT INTO votes(round_id,meme_id,user_id) VALUES(?,?,?)').run(round,one.id,aliceId)
  const own=await ok('dashboard',undefined,alice)
  assert.deepEqual(own.rounds.find((r:any)=>r.id===round).selected,[])
  assert.equal((await request('vote',{roundId:round,memeId:one.id},alice)).status,403)
  await ok('vote',{roundId:round,memeId:two.id},alice)
  // Also cover an invalid old ballot that survives until the final count.
  db.prepare('INSERT INTO votes(round_id,meme_id,user_id) VALUES(?,?,?)').run(round,one.id,aliceId)
  await ok('close',{roundId:round})
  dashboard=await ok('dashboard')
  const result=dashboard.rounds.find((r:any)=>r.id===round)
  assert.deepEqual(result.winners,[two.id]);assert.deepEqual(result.counts,{[two.id]:1})
  assert.equal(result.authors[one.id],'AliceSecret')
  const empty=(await ok('collections',{kind:'free',title:'No voting'})).id
  await upload(empty,alice,'Never revealed');await ok('collections/close',{collectionId:empty})
  dashboard=await ok('dashboard');assert.equal(dashboard.memes.find((m:any)=>m.title==='Never revealed').author,null)
})
