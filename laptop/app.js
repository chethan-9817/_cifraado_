const $ = id => document.getElementById(id)
let session='', creating=true, user='', page='', contacts=[], pending, url, timer, busy=false
const errors={
  create:'Choose a new profile name and a passphrase of at least 15 characters.',
  unlock:'Check the profile name and passphrase.',
  inspect:'Choose a valid Cifrado public card.',
  trust:'Could not verify. Check the card and choose an unused contact name.',
  protect:'Use a static RGB or RGBA PNG with room for this message.',
  seal:'Choose a nonempty file up to 8 MiB.',
  open:'Cannot verify. Check the expected sender and original PNG.',
  unseal:'Cannot verify. Check the expected sender and original attachment.'
}
const decode = data => new TextDecoder().decode(data)
const format = fp => fp.match(/.{16}/g).map(row=>row.slice(0,8)+'   '+row.slice(8)).join('\n')
function status(message=''){ $('status').textContent=message }
function clearResult(){
  if(url) URL.revokeObjectURL(url)
  url=null
  $('result').hidden=true
  $('photo').hidden=true
  $('photo').removeAttribute('src')
  $('plain').textContent=''
  $('download').removeAttribute('href')
  $('verified').textContent=''
  $('result-title').textContent=''
}
function clearCard(){
  pending=null
  $('compare').hidden=true
  $('their-fp').textContent=''
  $('match').checked=false
  $('trust').textContent='Show fingerprint →'
}
function mode(isNew){
  creating=isNew
  $('new').setAttribute('aria-pressed',creating)
  $('existing').setAttribute('aria-pressed',!creating)
  $('repeat-row').hidden=!creating
  $('repeat').required=creating
  $('login-title').textContent=creating?'Your local profile':'Welcome back'
  $('enter').textContent=creating?'Create profile →':'Unlock profile →'
  $('hint').textContent=creating?'Keep this passphrase safe. There’s no reset if you lose it.':'Use your existing Cifrado profile on this computer.'
  $('password').autocomplete=creating?'new-password':'current-password'
  $('password').value=$('repeat').value=''
  status()
}
function lock(reason=''){
  clearTimeout(timer)
  if(session) fetch('/api/lock',{method:'POST',headers:{'X-Cifrado':'1','X-Session':session,'Content-Type':'application/octet-stream'},keepalive:true}).catch(()=>{})
  session=user=''
  contacts=[]
  clearResult()
  clearCard()
  for(const id of ['signin','transfer','verify']) $(id).reset()
  for(const id of ['owner','user','fp','people','peer']) $(id).replaceChildren()
  $('desk').hidden=$('lock').hidden=true
  $('login').hidden=false
  mode(false)
  status(reason)
}
function active(){
  clearTimeout(timer)
  timer=setTimeout(()=>lock('Session locked. Unlock to continue.'),300000)
}
async function request(op,name='',text='',file=new Blob()){
  const parts=[]
  for(const data of [new Blob([name]),new Blob([text]),file]){
    const length=new DataView(new ArrayBuffer(4))
    length.setUint32(0,data.size)
    parts.push(length.buffer,data)
  }
  const start=session
  const response=await fetch('/api/'+op,{method:'POST',headers:{
    'X-Cifrado':'1','X-Session':session,'Content-Type':'application/octet-stream'
  },body:new Blob(parts)})
  if(response.status===401){lock();throw Error('Session expired. Unlock again.')}
  if(response.status===429) throw Error('Four sessions are active. Lock another tab or wait five minutes.')
  if([403,404,503].includes(response.status)) throw Error('Start the laptop service with npm run laptop, then open its local address.')
  if(!response.ok) throw Error(errors[op] || 'Could not complete this action.')
  const bytes=new Uint8Array(await response.arrayBuffer())
  if(start!==session) throw Error('Session changed. Try again.')
  session=response.headers.get('X-Session')||session
  active()
  return bytes
}
function run(action){
  return async event=>{
    event.preventDefault()
    if(busy)return
    busy=true
    status('Working locally…')
    const controls=[...document.querySelectorAll('button,input,select,textarea')].filter(el=>el.id!=='lock')
    controls.forEach(el=>el.disabled=true)
    try{await action();status()}
    catch(error){status(error.message)}
    finally{busy=false;controls.forEach(el=>el.disabled=false)}
  }
}
function showProfile(data){
  const [fingerprint,...rows]=decode(data).trim().split('\n')
  $('fp').textContent=format(fingerprint)
  $('user').textContent='Local profile  /  '+user
  $('owner').textContent=user
  contacts=rows.map(row=>row.split(' '))
  $('people').replaceChildren()
  if(!contacts.length) $('people').textContent='Verify your first contact to start sharing.'
  $('peer').replaceChildren(new Option('Select a verified contact',''))
  for(const [name,fp] of contacts){
    const item=document.createElement('details')
    const title=document.createElement('summary')
    title.textContent=name
    const print=document.createElement('pre')
    print.textContent=format(fp)
    item.append(title,print)
    $('people').append(item)
    $('peer').add(new Option(name,name))
  }
  $('login').hidden=true
  $('desk').hidden=$('lock').hidden=false
}
function labels(){
  const receive=page==='receive', png=!receive && $('format').value==='protect'
  $('kind').hidden=receive
  $('action-title').textContent=receive?'Open an attachment':'Protect a file'
  $('direction').textContent=receive?'Expected sender':'Recipient'
  $('file-label').textContent=receive?'Original .cifrado file or PNG':png?'Public PNG cover':'Photo or document'
  $('file').accept=receive?'.cifrado,.png':png?'image/png':''
  $('write').hidden=!png
  $('message').required=png
  $('explain').textContent=receive?'The sender’s signature must verify before you can view the contents.':png?
    'The cover stays public. Choose an 8-bit RGB or RGBA PNG up to 4096 × 4096 and 8 MiB.':
    'Encrypt the entire file, including metadata. Maximum 8 MiB.'
  $('go').textContent=receive?'Verify and open →':'Protect →'
}
function navigate(next){
  status()
  clearResult()
  clearCard()
  $('verify').reset()
  $('transfer').reset()
  $('peer').selectedIndex=0
  if(next!=='contacts' && !contacts.length){
    next='contacts'
    status('Exchange public cards and verify a contact first.')
  }
  page=next
  for(const button of document.querySelectorAll('[data-page]'))button.setAttribute('aria-pressed',button.dataset.page===page)
  $('contacts').hidden=page!=='contacts'
  $('transfer').hidden=page==='contacts'
  labels()
}
$('new').onclick=()=>mode(true)
$('existing').onclick=()=>mode(false)
$('lock').onclick=()=>lock()
window.addEventListener('pagehide',()=>lock())
$('signin').onsubmit=run(async()=>{
  if(creating && $('password').value!==$('repeat').value) throw Error('The passphrases differ.')
  user=$('name').value
  const result=await request(creating?'create':'unlock',user,$('password').value)
  $('signin').reset()
  showProfile(result)
  navigate('contacts')
})
for(const button of document.querySelectorAll('[data-page]'))button.onclick=()=>navigate(button.dataset.page)
$('export').onclick=run(async()=>{
  const bytes=await request('card')
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([bytes]))
  link.download=user+'.pub'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
})
$('pub').onchange=$('alias').oninput=clearCard
$('verify').onsubmit=run(async()=>{
  const card=$('pub').files[0]
  if(card.size>4096)throw Error('This public card is too large.')
  if(!pending){
    const fp=decode(await request('inspect','','',card))
    if(format(fp)===$('fp').textContent) throw Error('That’s your own card. Choose your contact’s card.')
    pending={fp,card}
    $('their-fp').textContent=format(fp)
    $('compare').hidden=false
    $('trust').textContent='Trust this contact'
    return
  }
  if(!$('match').checked)throw Error('Confirm all eight groups match before trusting this card.')
  showProfile(await request('trust',$('alias').value,pending.fp,pending.card))
  navigate('contacts')
})
$('format').onchange=()=>{ $('file').value=$('message').value=''; labels() }
$('done').onclick=()=>navigate(page)
function fileType(bytes){
  const header=bytes.slice(0,12)
  if(header[0]===137 && decode(header.slice(1,4))==='PNG')return ['image/png','png']
  if(header[0]===255 && header[1]===216 && header[2]===255)return ['image/jpeg','jpg']
  if(decode(header.slice(0,4))==='RIFF' && decode(header.slice(8))==='WEBP')return ['image/webp','webp']
  if(decode(header.slice(0,5))==='%PDF-')return ['application/pdf','pdf']
  return ['application/octet-stream','bin']
}
$('transfer').onsubmit=run(async()=>{
  const file=$('file').files[0], peer=$('peer').value
  const receive=page==='receive'
  if(!file.size || file.size>(receive?32:8)*1024*1024)throw Error('Choose a nonempty file within the size limit.')
  const png=fileType(new Uint8Array(await file.slice(0,12).arrayBuffer()))[1]==='png'
  const op=receive?(png?'open':'unseal'):$('format').value
  const data=await request(op,peer,op==='protect'?$('message').value:'',file)
  $('transfer').reset()
  $('transfer').hidden=true
  $('verified').textContent=receive?'Signature verified':'Signed and encrypted'
  $('result-title').textContent=(receive?'From ':'For ')+peer
  $('notice').textContent=receive?(op==='open'?'Lock or choose Done to clear this message.':'Saving makes a plaintext copy. Check the file type before opening it.'):'Send this as an original file attachment. Avoid resizing or compression.'
  $('result').hidden=false
  $('download').hidden=op==='open'
  if(op==='open'){
    $('plain').textContent=decode(data)
  }else{
    const [mime,ext]=fileType(data)
    url=URL.createObjectURL(new Blob([data],{type:mime}))
    $('download').href=url
    $('download').download=receive?'recovered.'+ext:op==='seal'?'attachment.cifrado':'message.png'
    $('download').textContent=receive?'Save plaintext copy ↓':'Download attachment ↓'
    if(mime.startsWith('image/')){
      $('photo').src=url
      $('photo').hidden=false
    }
  }
  data.fill(0)
})
