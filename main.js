import photo from './carrier.png'
import { sampleBytes, hex, traceByte, encodeSample, reveal } from './story.js'
const find = selector => document.querySelector(selector)
find('.fallback').src=photo
find('#picture').src=photo
const sections = [...document.querySelectorAll('section')]
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const model = find('#model')
const stage = find('#stage')
const message = find('#secret')
const story = {byte:0, bit:0, matching:true, trace:traceByte(0)}
const firstFullPage = sections.findIndex(section=>section.id==='technology')
const chapters = sections.slice(0,firstFullPage)
const links = sections.map(section=>{
  const link = document.createElement('a')
  link.href = '#'+section.id
  link.title = section.id
  link.setAttribute('aria-label',section.id)
  find('aside').append(link)
  return link
})
let draw, position=0
import('./scene.js').then(async module=>{
  draw=await module.createScene(model,reduced,story)
}).catch(()=>model.classList.add('static'))
function animate(time){
  if(draw && !dialog.open) draw(position,time)
  requestAnimationFrame(animate)
}
const logo=find('#logo').getContext('2d')
function assemble(amount){
  logo.clearRect(0,0,180,180)
  for(let y=0;y<17;y++){
    for(let x=0;x<17;x++){
      const border=(x<2||y<2||x>14||y>14)&&!(x>10&&y<6)
      const mountain=Math.abs(y-7-Math.abs(x-5))<1.3||x>9&&Math.abs(y-9-Math.abs(x-12))<1.3
      if(border||mountain||(x>=14&&y<3)||(x>=9&&x<12&&y>=4&&y<7)){
        logo.fillStyle='hsl('+(19+x*.6)+' 58% '+(22+x*1.5)+'%)'
        logo.fillRect(x*9+14+Math.sin(y*17+x)*90*(1-amount),y*9+14+(1-amount)*Math.cos(x*19+y)*90,8,8)
      }
    }
  }
}
const clamp=n=>Math.min(1,Math.max(0,n))
function updateTrace(){
  const trace=traceByte(story.byte)
  story.trace=trace
  find('#selected').textContent=hex(trace.value)+' → '+trace.bits
  find('#byte-label').textContent='Byte '+hex(trace.value)
  find('#pixel-label').textContent='Pixel '+(story.bit+1)+' · Red'
  find('#channel').textContent=trace.original[story.bit]+' → '+trace.red[story.bit]
  find('#extracted').textContent=trace.extracted
  find('#restored').textContent=hex(trace.restored)
  find('#match').setAttribute('aria-pressed',story.matching)
  find('#wrong').setAttribute('aria-pressed',!story.matching)
  byteButtons.forEach((button,i)=>button.setAttribute('aria-pressed',story.byte===i))
  bitButtons.forEach((button,i)=>{
    button.textContent=trace.bits[i]
    button.setAttribute('aria-label','Pixel '+(i+1)+', bit '+trace.bits[i])
    button.setAttribute('aria-pressed',story.bit===i)
  })
  story.version=(story.version||0)+1
}

function updateRecovery(){
  const result=position<5.87
    ? {status:'Checking the authentication tag…',message:'•••• •• •• ••'}
    : reveal(story.text,story.matching)
  const status=find('#step')
  const output=find('blockquote')
  if(status.textContent!==result.status)status.textContent=result.status
  if(output.textContent!==result.message)output.textContent=result.message
}

function choices(selector,field){
  return sampleBytes.map((value,i)=>{
    const button=document.createElement('button')
    button.textContent=hex(value)
    button.onclick=()=>{
      story[field]=i
      updateTrace()
    }
    find(selector).append(button)
    return button
  })
}
const byteButtons=choices('#encryption .bytes','byte')
const bitButtons=choices('#bits','bit')
function selectKey(matching){
  if(position<5.87) find('#recovery').scrollIntoView()
  story.matching=matching
  updateTrace()
  updateRecovery()
}
find('#match').onclick=()=>selectKey(true)
find('#wrong').onclick=()=>selectKey(false)

function update(){
  const current=sections.findLastIndex(section=>section.offsetTop<=scrollY+1)
  const index=Math.max(0,current)
  position=Math.min(sections.length-1,index+Math.max(0,scrollY-sections[index].offsetTop)/sections[index].offsetHeight)
  const active=Math.round(position)
  document.body.classList.toggle('moved',scrollY>30)
  links.forEach((link,i)=>link.classList.toggle('active',i===active))
  const navIndex=active>=firstFullPage?active-firstFullPage+2:Math.min(active,1)
  document.querySelectorAll('nav a').forEach((link,i)=>link.classList.toggle('active',i===navIndex))
  const opacity=clamp((firstFullPage-.35-position)*3)
  stage.style.opacity=opacity
  model.inert=opacity<.4
  model.style.pointerEvents=opacity<.4?'none':'auto'
  const narrow=innerWidth<=800
  const pin=narrow && innerHeight>=740 && active<firstFullPage
  chapters.forEach((section,i)=>{
    const copy=section.querySelector('.copy')
    if(!narrow && i>0 && innerHeight>610){
      const distance=position-i
      const hold=Math.max(-.26,Math.min(.26,distance))
      copy.style.visibility=Math.abs(distance)>.52?'hidden':''
      copy.style.translate='0 '+(section.offsetHeight*hold)+'px'
      copy.style.filter='opacity('+clamp((.52-Math.abs(distance))/.2)+')'
      return
    }
    copy.style.visibility=pin && i!==active?'hidden':''
    copy.style.translate=pin && i===active?'0 '+(-section.getBoundingClientRect().top)+'px':''
    copy.style.filter=pin?'opacity('+clamp((.5-Math.abs(i-position))*6)+')':''
  })
  stage.style.transform=narrow&&!pin?'translateY('+(sections[active].getBoundingClientRect().bottom-innerHeight)+'px)':''
  find('.rotate').style.opacity=clamp(1-position*2)
  stage.style.setProperty('--shadow', 1-clamp((position-1.3)*2))
  updateRecovery()
  assemble(reduced?1:clamp((position-firstFullPage-.35)*1.65))
}
message.oninput=()=>{
  story.text=message.value
  const encoded=encodeSample(story.text)
  story.prefix=encoded.prefix
  find('#count').textContent=message.value.length+' / 500'
  find('#byte-count').textContent=encoded.count+(encoded.count===1?' byte':' bytes')
  find('#plain').textContent=encoded.prefix.join(' ')+(encoded.count>8?' …':'')
  updateTrace()
  update()
}
message.oninput()
addEventListener('scroll',update,{passive:true})
addEventListener('resize',update)
document.fonts.ready.then(update)
const dialog=find('dialog')
const draft=find('#draft')
const output=find('output')
let decoding=false, timer, url
function reset(){
  clearInterval(timer)
  find('#pipeline').value=0
  find('#simulate').disabled=false
  output.textContent=decoding?'Preview recovery with the sample text.':'Ready for preview'
}
function mode(decode){
  decoding=decode
  find('#encode').setAttribute('aria-pressed',!decode)
  find('#decode').setAttribute('aria-pressed',decode)
  draft.readOnly=decode
  find('#simulate').textContent=decode?'Preview recovery':'Preview encoding'
  reset()
}
draft.oninput=()=>{
  find('#length').textContent=draft.value.length+' / 500'
  reset()
}
document.querySelectorAll('.open').forEach(button=>button.onclick=()=>{
  find('#setup').hidden=false
  find('#sample-workspace').hidden=true
  dialog.setAttribute('aria-labelledby','title')
  dialog.showModal()
  dialog.scrollTop=0
  document.body.style.overflow='hidden'
})
if(location.origin==='http://127.0.0.1:4173') find('#laptop-open').href='/app'
find('#android-open').onclick=event=>{
  if(!/Android/i.test(navigator.userAgent)){
    event.preventDefault()
    find('#launch-help').textContent='Open this page on your Android device with Cifrado installed. On desktop, choose Open on this laptop.'
  }
}
find('#sample').onclick=()=>{
  find('#setup').hidden=true
  find('#sample-workspace').hidden=false
  dialog.setAttribute('aria-labelledby','sample-title')
  dialog.scrollTop=0
  draft.value=message.value
  draft.oninput()
  mode(false)
  draft.focus()
}
find('#close').onclick=()=>dialog.close()
dialog.onclose=()=>{
  reset()
  if(url) URL.revokeObjectURL(url)
  url=undefined
  find('#picture').src=photo
  find('input[type=file]').value=''
  draft.value=''
  document.body.style.overflow=''
}
find('#encode').onclick=()=>mode(false)
find('#decode').onclick=()=>mode(true)
function preview(file){
  if(!file)return
  reset()
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)){
    output.textContent='Choose a PNG, JPEG or WebP image.'
    return
  }
  if(url)URL.revokeObjectURL(url)
  url=URL.createObjectURL(file)
  find('#picture').src=url
}
find('#picture').onerror=()=>{
  find('#picture').src=find('.fallback').src
  output.textContent='Could not read that file. Showing the sample image.'
}
find('input[type=file]').onchange=e=>preview(e.target.files[0])
find('.drop').ondragover=e=>e.preventDefault()
find('.drop').ondrop=e=>{
  e.preventDefault()
  preview(e.dataTransfer.files[0])
}
find('#simulate').onclick=()=>{
  if(!draft.value.trim()){
    output.textContent='Enter sample text in Encode first.'
    return
  }
  reset()
  find('#simulate').disabled=true
  const labels=decoding?['Read PNG','Extract payload','Verify key','Demo message — '+draft.value]:
    ['Read message','Encrypt text','Embed in pixels','PNG preview complete · Simulation only']
  let index=0
  timer=setInterval(()=>{
    output.textContent=labels[index++]
    find('#pipeline').value=index
    if(index===4){
      clearInterval(timer)
      find('#simulate').disabled=false
    }
  },reduced?50:480)
}
requestAnimationFrame(animate)
