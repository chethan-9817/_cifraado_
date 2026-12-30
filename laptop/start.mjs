import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join, delimiter } from 'node:path'
import { createLaptop } from './server.mjs'

const paths = [process.env.PATH, join(homedir(), '.cargo', 'bin')].join(delimiter)
for (const [command,args] of [
  ['cargo',['build','--locked','--bin','cifrado','--manifest-path','baseline/Cargo.toml']],
  [process.execPath,['node_modules/vite/bin/vite.js','build']]
]) {
  const result=spawnSync(command,args,{stdio:'inherit',env:{...process.env,PATH:paths}})
  if(result.error) console.error(result.error.message)
  if(result.status!==0) process.exit(1)
}
const server=createLaptop()
server.on('error',err=>{
  console.error(err.code==='EADDRINUSE'?'Port 4173 is in use. Stop the previous preview or laptop process first.':err.message)
  process.exitCode=1
})
server.listen(4173,'127.0.0.1',()=>console.log('Cifrado laptop • http://127.0.0.1:4173/app'))
