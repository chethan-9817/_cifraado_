import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {createLaptop} from './server.mjs'

test('local sessions, verified exchange, tampering and lock', async t=>{
  const root=await mkdtemp(join(tmpdir(),'cifrado-laptop-'))
  const server=createLaptop({...process.env,LOCALAPPDATA:root,HOME:root})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{
    server.close()
    await once(server,'close')
    await rm(root,{recursive:true,force:true,maxRetries:3})
  })
  const origin='http://127.0.0.1:'+server.address().port
  function client(){
    let token=''
    return async (op,name='',text='',file=[],expected=200)=>{
      const parts=[name,text,file].flatMap(value=>{
        const bytes=Buffer.from(value)
        const size=Buffer.alloc(4)
        size.writeUInt32BE(bytes.length)
        return [size,bytes]
      })
      const res=await fetch(origin+'/api/'+op,{method:'POST',headers:{
        origin,'Content-Type':'application/octet-stream','X-Cifrado':'1','X-Session':token
      },body:Buffer.concat(parts)})
      assert.equal(res.status,expected,op)
      token=res.headers.get('X-Session')||token
      return Buffer.from(await res.arrayBuffer())
    }
  }
  assert.equal((await fetch(origin+'/api/create',{method:'POST',headers:{origin:'https://example.org'}})).status,403)
  assert.equal((await fetch(origin+'/baseline/src/main.rs')).status,403)
  const cm=client(),pa=client()
  const pw='temporary test fixture only'
  const fp=(await cm('create','CM',pw)).toString().trim()
  const pp=(await pa('create','Pa',pw)).toString().trim()
  const cmCard=await cm('card'),paCard=await pa('card')
  assert.equal((await pa('inspect','','',cmCard)).toString(),fp)
  await cm('trust','Pa',fp,paCard,422)
  await cm('trust','Pa',pp,paCard)
  await pa('trust','CM',fp,cmCard)
  const photo=await readFile(new URL('../carrier.png',import.meta.url))
  const text='Hello Pa 🌅\n7 PM'
  const png=await cm('protect','Pa',text,photo)
  assert.equal((await pa('open','CM','',png)).toString(),text)
  await cm('open','Pa','',png,422)
  const file=await cm('seal','Pa','',photo)
  assert.deepEqual(await pa('unseal','CM','',file),photo)
  file[file.length-1]^=1
  assert.equal((await pa('unseal','CM','',file,422)).length,0)
  await pa('lock','','',[],204)
  await pa('card','','',[],401)
  await pa('unlock','Pa','incorrect',[],422)
  assert.ok((await pa('unlock','Pa',pw)).toString().includes('CM '+fp))
  await pa('lock','','',[],204)
  await cm('lock','','',[],204)
})
