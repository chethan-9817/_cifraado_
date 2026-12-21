import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createCamera } from './camera.js'
import { createSequence } from './sequence.js'
import rim from './rim.json'

const clamp = value => Math.max(0, Math.min(1, value))
function ramp(value, start, end) {
  const t = clamp((value - start) / (end - start))
  return t*t*(3-2*t)
}

export async function createScene(model, reduced, story) {
  const carrier = model.querySelector('img')
  await carrier.decode()
  const printHeight = 3 * carrier.naturalHeight / carrier.naturalWidth
  const renderer = new T.WebGLRenderer({alpha:true, antialias:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6))
  const canvas = renderer.domElement
  document.querySelector('#stage').prepend(canvas)
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(36,1,.1,80)
  camera.position.z = 8
  const root = new T.Group()
  scene.add(root)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(rim.positions,3))
  geometry.setIndex(rim.indices)
  geometry.computeVertexNormals()
  const material = color => new T.MeshStandardMaterial({color,metalness:.62,roughness:.28})
  function add(parent, shape, finish, x=0,y=0,z=0){
    const object = new T.Mesh(shape,finish)
    object.position.set(x,y,z)
    parent.add(object)
    return object
  }
  const studio = new RoomEnvironment()
  const pmrem = new T.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(studio,.035).texture
  scene.environmentIntensity = .8
  studio.dispose()
  pmrem.dispose()
  scene.add(new T.HemisphereLight(0xfff8eb,0xd0b18f,.68))
  for (const [x,y,color,power] of [[-4,5,0xfff4e8,2.05],[5,1,0xfff8ec,1.05],[2,3,0xffffff,1.5]]) {
    const light = new T.DirectionalLight(color,power)
    light.position.set(x,y,x===2?-4:3)
    scene.add(light)
  }
  const texture = new T.Texture(carrier)
  texture.needsUpdate = true
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=4
  const outline=new T.Shape()
  outline.moveTo(-1.42,-1)
  outline.lineTo(1.42,-1).quadraticCurveTo(1.5,-1,1.5,-.92)
  outline.lineTo(1.5,.92).quadraticCurveTo(1.5,1,1.42,1)
  outline.lineTo(-1.42,1).quadraticCurveTo(-1.5,1,-1.5,.92)
  outline.lineTo(-1.5,-.92).quadraticCurveTo(-1.5,-1,-1.42,-1)
  const plane=new T.ShapeGeometry(outline)
  const {position,uv}=plane.attributes
  for(let i=0;i<position.count;i++) uv.setXY(i,position.getX(i)/3+.5,position.getY(i)/2+.5)
  const image=add(root,plane,new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,transparent:true}))
  // The Blender frame and the photo plane are both three units wide and two tall.
  image.scale.y = printHeight / 2
  const frames=[0xc89059,0x855534,0xb88051].map((color,i)=>{
    const layer=new T.Group()
    layer.scale.y = image.scale.y
    root.add(layer)
    const edge=material(color)
    edge.emissive.set(color)
    edge.emissiveIntensity=.34
    edge.transparent=true
    add(layer,geometry,edge)
    if(i) add(layer,plane,new T.MeshBasicMaterial({color,transparent:true,opacity:.14,side:T.DoubleSide}))
    return layer
  })
  const {body,pose,axis,stages,radii} = createCamera(root)
  const animateStory = createSequence(scene,story,reduced)
  const columns = innerWidth < 800 ? 64 : 96
  const size=3/columns
  const rows = Math.round(printHeight / size)
  const rowHeight = printHeight / rows
  const blocks=new T.InstancedMesh(new T.BoxGeometry(size,rowHeight,size),new T.MeshBasicMaterial({transparent:true}),columns*rows)
  root.add(blocks)
  const dummy=new T.Object3D()
  const sample=document.createElement('canvas')
  sample.width=columns
  sample.height=rows
  const context=sample.getContext('2d')
  const colors=[]
  context.drawImage(carrier,0,0,columns,rows)
  const samples=context.getImageData(0,0,columns,rows).data
  for(let i=0;i<samples.length;i+=4){
    colors.push(new T.Color().setRGB(samples[i]/255,samples[i+1]/255,samples[i+2]/255,T.SRGBColorSpace))
  }
  const seeds=Array.from({length:blocks.count},()=>Math.random())
  const copper = new T.Color(0xb1612c)
  const gold = new T.Color(0xffd497)
  const source = new T.Vector3()
  const tone = new T.Color()
  function scatter(amount,split,transition,comparison,tear){
    const pixelScale=(1-.18*amount)*ramp(transition,0,.21)*ramp(amount,0,.24)
    for(let i=0;i<blocks.count;i++){
      const random=seeds[i]
      const x=(i%columns+.5)*size-1.5
      const y=printHeight/2-(Math.floor(i/columns)+.5)*rowHeight
      // Nearby pixels stay together along a jagged seam as the photo opens.
      const seam=.085*Math.sin(9*x)+.04*Math.cos(26*x)+.08*(random-.5)
      const side=y<seam?-1:1
      const curl=tear*Math.max(0,1-Math.abs(y-seam)*2)
      const drift=amount*random**4*(1-.8*tear)
      dummy.position.set(x*(1+drift*.21),y+side*(tear*.36+drift*.25),drift*.65+curl*.28)
      // Follow the moving lens surfaces before the cubes spread into the print.
      const ring = i%9
      const flight = ramp(transition,random*.22, .72+random*.28)
      if(flight<1){
        if(ring < stages.length){
          const angle=random*Math.PI*2
          const radius=radii[ring]*(.76+.24*seeds[(i+1)%blocks.count])
          source.set(radius*Math.cos(angle),radius*Math.sin(angle),stages[ring].group.position.z)
          source.add(axis.position)
        }else{
          source.set(x,y*1.76/printHeight,.37)
        }
        dummy.position.lerp(source,1-flight)
      }
      dummy.rotation.set(drift*2+side*curl*.82,drift*3,drift)
      const marked=random>.89 && (x+1.5)/3>split
      const lit=marked || (random>.89 && amount>.1)
      dummy.scale.setScalar(marked ? Math.max(pixelScale,.85*comparison) : pixelScale)
      dummy.updateMatrix()
      blocks.setMatrixAt(i,dummy.matrix)
      tone.copy(random>.95?gold:copper)
      if(!lit)tone.lerp(colors[i],flight)
      blocks.setColorAt(i,tone)
    }
    blocks.instanceMatrix.needsUpdate=true
    blocks.instanceColor.needsUpdate=true
  }
  const stars=new T.BufferGeometry()
  stars.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:2100},()=>Math.random()*16-8),3))
  const dust=new T.Points(stars,new T.PointsMaterial({color:0x8b522d,size:.01,transparent:true,opacity:.24}))
  dust.position.z=-5
  scene.add(dust)
  const fragments=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial(),98)
  root.add(fragments)
  for(let i=0;i<98;i++){
    const angle=Math.random()*6.28
    const radius=1.12+Math.random()*.6
    dummy.position.set(Math.cos(angle)*1.6*radius,Math.sin(angle)*radius,Math.random()-.5)
    dummy.scale.setScalar(.006+.036*Math.random()**3)
    dummy.rotation.set(angle,angle,angle)
    dummy.updateMatrix()
    fragments.setMatrixAt(i,dummy.matrix)
    fragments.setColorAt(i,new T.Color(i%3?0xb77a41:0x6a391d))
  }
  const lens=document.querySelector('#lens')
  const zoom=lens.getContext('2d')
  zoom.imageSmoothingEnabled=false
  let drag, yaw=0,pitch=0, targetX=0,targetY=0,dirty=true,last=-1
  let width,height,view,centerX,centerY,scale
  function resize(){
    width=innerWidth
    height=innerHeight
    renderer.setSize(width,height)
    camera.aspect=width/height
    camera.updateProjectionMatrix()
    const rect=model.getBoundingClientRect()
    view=2*8*Math.tan(Math.PI/10)/height
    centerX=(rect.left+rect.width/2-width/2)*view
    centerY=(height/2-model.offsetTop-rect.height/2)*view
    scale=Math.min(rect.width/3.75,rect.height/2.86)*view
    dirty=true
  }
  resize()
  addEventListener('resize',resize)
  model.onpointerdown=e=>{
    model.setPointerCapture(e.pointerId)
    drag=[e.clientX,e.clientY,yaw,pitch]
  }
  model.onlostpointercapture=()=>drag=null
  model.ondblclick=()=>{yaw=pitch=0;dirty=true}
  model.onkeydown=e=>{
    if(e.key==='Home') model.ondblclick()
    if(e.key.startsWith('Arrow')){
      e.preventDefault()
      yaw+=e.key==='ArrowRight'?.15:e.key==='ArrowLeft'?-.15:0
      pitch+=e.key==='ArrowUp'?.15:e.key==='ArrowDown'?-.15:0
      dirty=true
    }
  }
  model.onpointermove=e=>{
    const rect=model.getBoundingClientRect()
    targetX=(e.clientX-rect.left)/rect.width-.5
    targetY=(e.clientY-rect.top)/rect.height-.5
    if(drag){
      yaw=drag[2]+(e.clientX-drag[0])*.009
      pitch=drag[3]+(e.clientY-drag[1])*.007
    }
    if(last>2.38 && last<3.65 && Math.abs(targetY)>.09){
      lens.style.display='block'
      lens.style.left=e.clientX-rect.left+'px'
      lens.style.top=e.clientY-rect.top+'px'
      zoom.drawImage(sample,clamp(targetX+.5)*(columns-8),clamp(targetY+.5)*(rows-8),8,8,0,0,144,144)
    }else lens.style.display='none'
    dirty=true
  }
  model.onpointerleave=()=>{targetX=targetY=0;lens.style.display='none'}
  const split=document.querySelector('#split')
  split.oninput=()=>dirty=true
  let previous=0, version=-1
  function draw(progress,time){
    if(progress>6.7)return
    if(progress===last&&!dirty&&version===story.version&&(reduced||time-previous<16))return
    version=story.version
    previous=time
    const changed=dirty||last!==progress
    last=progress
    dirty=false
    const t=reduced?0:time*.001
    const cameraView = 1-ramp(progress,1.44,1.96)
    const explode = ramp(progress,.54,1.29)
    const dissolve = ramp(progress,1.35,1.91)
    const pixels = ramp(progress,1.35,1.9)-ramp(progress,3.22,3.83)
      +ramp(progress,4.24,4.82)-ramp(progress,5.16,5.78)
    const tear = ramp(progress,2.23,2.84)-ramp(progress,3.22,3.76)
      +ramp(progress,4.29,4.86)-ramp(progress,5.11,5.64)
    const lockView = ramp(progress,1.57,1.9)-ramp(progress,2.14,2.65)
      +ramp(progress,5.12,5.61)
    const comparison = ramp(progress,3.83,4)-ramp(progress,4,4.25)
    const travel = Math.sin(Math.PI*ramp(progress,4.09,4.6))
    const closeUp = Math.sin(Math.PI*ramp(progress,0,.76))
    const compact = width<=800
    const turn = compact ? .4 : .64
    const spread = explode*cameraView
    const swivel = turn + .54*explode - .16*closeUp
    root.position.set(
      centerX+scale*((compact?.09:-.05)*cameraView+(compact?.31:.43)*spread),
      centerY+scale*(Math.sin(t*1.2)*.026+.065*cameraView),
      0
    )
    root.scale.setScalar(scale*(1+.04*closeUp-.045*pixels-(compact?.36:.28)*spread-.32*travel-.14*lockView))
    root.rotation.set(
      pitch+(.27-.17*explode)*cameraView+targetY*.22,
      yaw-swivel*cameraView-.32*pixels+targetX*.32+travel*.72,
      (.08-.18*explode)*cameraView+Math.sin(t*.63)*.017
    )
    pose(progress,explode)
    body.visible=dissolve<.82
    // The front element releases first, followed by the sensor and housing.
    stages.forEach(({group},i)=>{
      group.scale.setScalar(1-ramp(dissolve,.32-i*.055,.56-i*.055))
    })
    body.scale.setScalar(1-ramp(dissolve,.39,.82))
    image.material.opacity=(1-ramp(pixels,0,.24))*(1-lockView)
    image.visible=progress>3 && image.material.opacity>0
    frames.forEach((frame,i)=>{
      const gap=1+pixels
      frame.position.set(i*.028*gap,i*.12*gap,-i*(.06+.29*gap))
      frame.rotation.z=-i*.035*gap
      frame.children[0].material.opacity=(1-pixels)*(1-lockView)*(i?.65:1)
      if(i)frame.children[1].material.opacity=.15*(1-pixels)*(1-lockView)
      frame.visible=progress>3 && pixels<.98 && lockView<1
    })
    blocks.visible=pixels>.01||comparison>.01
    blocks.position.z=comparison*.044
    blocks.material.opacity=1-.91*lockView
    if(blocks.visible&&changed)scatter(pixels,comparison>.01?split.value/100:1,dissolve,comparison,tear)
    if(progress<2.38 || progress>3.65)lens.style.display='none'
    animateStory(progress,time,root,centerX,centerY,scale)
    fragments.rotation.z=t*.025
    dust.rotation.z=t*.008
    renderer.render(scene,camera)
  }
  carrier.hidden=true
  return draw
}
