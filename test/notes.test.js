import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createApp } from '../server/app.js'

async function fixture(file = ':memory:') {
  const { app, db } = createApp(file)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/api/notes'
  function client() {
    let cookie = ''
    return async (method='GET', path='', body, headers={}) => {
      const response = await fetch(base + path, { method, headers: {
        Cookie:cookie, 'Content-Type':'application/json', ...headers
      }, body: body === undefined ? undefined : JSON.stringify(body) })
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
      return { status:response.status, cookie, data:response.status===204?null:await response.json() }
    }
  }
  return {client, close:async () => {
    await new Promise(resolve => server.close(resolve))
    db.close()
  }}
}

const example = {title:'  Study plan  ', content:'中文 🌿\nIt’s Friday!', tag:'Study'}
test('create, read, edit, delete and missing IDs', async t => {
  const f = await fixture()
  t.after(f.close)
  const call = f.client()
  const initial = await call()
  assert.equal(initial.status,200)
  const saved = await call('POST','',example)
  assert.equal(saved.status,201)
  assert.equal(saved.data.title,'Study plan')
  const url = '/' + saved.data.id
  assert.deepEqual((await call('GET',url)).data,saved.data)
  assert.equal((await call()).data.length,initial.data.length+1)
  const edit = await call('PUT',url,{...example,content:'Revised',pinned:1})
  assert.equal(edit.data.created,saved.data.created)
  assert.equal((await call('GET',url)).data.content,'Revised')
  assert.equal((await call('DELETE',url)).status,204)
  for (const verb of ['GET','PUT','DELETE'])
    assert.equal((await call(verb,url,verb==='PUT'?example:undefined)).status,404)
})

test('input validation and cross-site rejection', async t => {
  const f = await fixture()
  t.after(f.close)
  const call = f.client()
  assert.equal((await call('POST','',example)).status,401)
  await call()
  for (const invalid of [{title:' '},{title:'a'.repeat(121)},{content:2},{content:'\n'},{content:'x'.repeat(20001)},{tag:'!'},{pinned:2}])
    assert.equal((await call('POST','',{...example,...invalid})).status,400)
  assert.equal((await call('POST','',{title:'x'.repeat(120),content:'a'.repeat(20000)})).status,201)
  assert.equal((await call('POST','',example,{'Sec-Fetch-Site':'cross-site'})).status,403)
  assert.equal((await call('GET','/abc')).status,404)
})

test('browser isolation on list, read, update and delete', async t => {
  const f = await fixture()
  t.after(f.close)
  const a = f.client(), b = f.client()
  await a()
  const saved = await a('POST','',example)
  const url = '/' + saved.data.id
  assert.ok(!(await b()).data.some(n => n.id===saved.data.id))
  assert.equal((await b('GET',url)).status,404)
  assert.equal((await b('PUT',url,example)).status,404)
  assert.equal((await b('DELETE',url)).status,404)
  assert.equal((await a('GET',url)).status,200)
})

test('file survives a server and database restart, including an empty library', async t => {
  const dir = mkdtempSync(join(tmpdir(),'folio-test-'))
  const file = join(dir,'test.db')
  let f = await fixture(file)
  t.after(async () => {
    await f.close()
    rmSync(dir,{recursive:true,force:true})
  })
  const a = f.client()
  const { cookie, data } = await a()
  for (const note of data) await a('DELETE','/'+note.id)
  assert.equal((await a()).data.length,0)
  const saved = await a('POST','',example)
  await f.close()
  f = await fixture(file)
  const after = await f.client()('GET','',undefined,{Cookie:cookie})
  assert.deepEqual(after.data,[saved.data])
})
