import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { sampleBytes, hex } from './story.js'

const ramp = T.MathUtils.smoothstep
const mix = T.MathUtils.lerp

function part(parent, shape, material, x, y, z) {
  const object = new T.Mesh(shape,material)
  object.position.set(x,y,z)
  parent.add(object)
  return object
}

function padlock(parent) {
  const lock = new T.Group()
  parent.add(lock)
  const brass = new T.MeshStandardMaterial({color:0xd6964e,metalness:.73,roughness:.32})
  const trim = new T.MeshStandardMaterial({color:0xffd899,metalness:.8,roughness:.24})
  const dark = new T.MeshStandardMaterial({color:0x422415,roughness:.58})
  const cutout = new T.MeshBasicMaterial({color:0x25140d})
  const steel = new T.MeshStandardMaterial({color:0xe3ddd4,metalness:.88,roughness:.19})
  part(lock,new RoundedBoxGeometry(1.16,.84,.48,5,.11),brass,0,0,0)
  part(lock,new RoundedBoxGeometry(1.08,.755,.055,4,.07),dark,0,0,.23)
  part(lock,new RoundedBoxGeometry(1.025,.7,.05,4,.06),brass,0,0,.244)
  for (const side of [-1,1]) {
    for (const y of [-.25,.25]) {
      part(lock,new T.SphereGeometry(.026,12,8),trim,side*.415,y,.27)
    }
    part(lock,new T.CylinderGeometry(.122,.13,.066,32),dark,side*.345,.418,0)
  }
  const dial = new T.Group()
  lock.add(dial)
  part(dial,new T.TorusGeometry(.224,.019,12,60),trim,0,0,.286)
  part(dial,new T.CircleGeometry(.215,60),dark,0,0,.28)
  part(dial,new T.CircleGeometry(.17,48),brass,0,0,.287)
  part(dial,new T.CircleGeometry(.067,36),cutout,0,.044,.295)
  part(dial,new RoundedBoxGeometry(.057,.12,.02,3,.01),cutout,0,-.052,.29)

  // The shackle pivots about its left post after lifting clear of the case.
  const shackle = new T.Group()
  lock.add(shackle)
  const arch = new T.TorusGeometry(.345,.087,16,64,Math.PI)
  part(shackle,arch,steel,.345,.725,0)
  part(shackle,new T.CylinderGeometry(.087,.087,.61,36),steel,0,.42,0)
  part(shackle,new T.CylinderGeometry(.087,.087,.374,36),steel,.69,.54,0)
  return {lock,shackle,dial}
}

// Textures are redrawn only when a label changes, including when scrubbing backwards.
function label(parent, width, height, paper) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(160*width/height)
  canvas.height = 160
  const context = canvas.getContext('2d')
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const face = new T.MeshBasicMaterial({map,transparent:true,depthWrite:false})
  const object = new T.Group()
  parent.add(object)
  part(object,new RoundedBoxGeometry(width,height,.075,3,.036),paper,0,0,0)
  part(object,new T.PlaneGeometry(width*.94,height*.94),face,0,0,.04)
  let previous
  function write(text) {
    if (text===previous) return
    previous=text
    context.clearRect(0,0,canvas.width,canvas.height)
    context.fillStyle='#fff8e9'
    context.textAlign='center'
    context.textBaseline='middle'
    context.font='bold '+(text.length===1?110:80)+'px monospace'
    context.fillText(text,canvas.width/2,83,canvas.width*.92)
    map.needsUpdate=true
  }
  return {object,write}
}

export function createSequence(scene, story, reduced) {
  const stage = new T.Group()
  scene.add(stage)
  const {lock,shackle,dial} = padlock(stage)
  const coffee = new T.MeshStandardMaterial({color:0x48271a,roughness:.55})
  const copper = new T.MeshStandardMaterial({color:0xa74a16,roughness:.43})
  const tiles = sampleBytes.map(()=>label(stage,.34,.36,coffee))
  const note = label(stage,2.94,.42,coffee)
  const destination = new T.Vector3()
  let keyProgress = 1
  let lastTime = 0

  return function animate(progress,time,root,centerX,centerY,scale) {
    const shown = ramp(progress,1.35,1.76)*(1-ramp(progress,3.15,3.76))
    const received = ramp(progress,4.36,4.96)
    stage.visible = shown+received>0
    if (!stage.visible) return
    const elapsed = Math.min(.08,(time-lastTime)/1000)
    lastTime = time
    const target = Number(story.matching)
    keyProgress = reduced ? target : T.MathUtils.damp(keyProgress,target,10,elapsed)
    const t = reduced ? 0 : time*.001
    stage.position.set(centerX,centerY,0)
    stage.scale.setScalar(scale)
    const seal = ramp(progress,1.58,2.03)
    const unlock = ramp(progress,5.32,5.95)*keyProgress
    const open = 1-seal+unlock
    const lockScale = ramp(progress,1.5,1.87)*(1-ramp(progress,2.18,2.8))
      +ramp(progress,5.03,5.62)
    lock.visible=lockScale>0
    lock.scale.setScalar(lockScale*.94)
    lock.position.set(.06,.03+Math.sin(t*1.5)*.026,.26)
    lock.rotation.set(.1, -.38+Math.sin(t*.82)*.11 +.4*(1-lockScale),-.075)
    shackle.position.set(-.345,open*.26,0)
    shackle.rotation.y=-ramp(open,.65,1)*.61
    dial.rotation.z=(seal-unlock)*Math.PI/2

    // The eight tiles first represent bytes, then the eight bits of the chosen byte.
    // On arrival they retrace the same path from the carrier to the lock.
    const showBits = ramp(progress,2.15,2.66)-ramp(progress,5.2,5.63)
    const rowY = mix(-.86,0,showBits)
    // Gather the row at the selected byte before unfolding its eight bits.
    const gather = Math.sin(Math.PI*showBits)
    const byteX = (story.byte-3.5)*.38
    const reveal = story.matching ? unlock : 0
    const characters = Array.from(story.text.trim())
    const shortText = characters.slice(0,19).join('')+(characters.length>19?'…':'')
    note.object.visible = reveal>.5 && !!shortText
    if (note.object.visible) {
      const shownCharacters=Math.ceil(ramp(reveal,.5,1)*Array.from(shortText).length)
      note.write(Array.from(shortText).slice(0,shownCharacters).join(''))
      note.object.position.set(0,-.85,.38)
      note.object.scale.setScalar(ramp(reveal,.5,1))
    }
    for (const [i,tile] of tiles.entries()) {
      const flip = ramp(progress,1.52+i*.033,1.76+i*.033)
      const plain = story.prefix[i] || '·'
      const byte = flip<.5 ? plain : hex(sampleBytes[i])
      tile.write(showBits>.5 ? story.trace.bits[i] : byte)
      const selected = i===(showBits>.5 ? story.bit : story.byte)
      const object = tile.object
      object.children[0].material = selected ? copper : coffee
      const enter = ramp(progress,1.35+i*.023,1.61+i*.023)
      const embed = ramp(progress,3.05+i*.045,3.39+i*.045)
      const extract = ramp(progress,4.36+i*.042,4.69+i*.042)
      const inImage = embed-extract
      const focus = i===story.byte ? 1 : 1-gather
      const tileScale = enter*(1-inImage)*(1-ramp(reveal,.14,.56))*focus
      object.visible = tileScale>.001
      if (!object.visible) continue
      const x=(i-3.5)*.38
      object.position.set(mix(x,byteX,gather),rowY+Math.sin(t*1.5+i*.7)*.018,.48)
      // The destinations use the photo's moving local axes, even when dragged.
      destination.set(x*.94,(i%2===0?1:-1)*.27,0)
      destination.multiplyScalar(root.scale.x/scale).applyQuaternion(root.quaternion)
      destination.y+=(root.position.y-centerY)/scale
      object.position.lerp(destination,inImage)
      object.position.y+=Math.sin(inImage*Math.PI)*.16*(i%2===0?1:-1)
      object.position.z+=Math.sin(inImage*Math.PI)*.35
      const tilt = Math.sin(Math.PI*flip)+Math.sin(Math.PI*showBits)
      object.rotation.set(tilt*1.45, -.21*x, inImage*1.7)
      object.scale.setScalar(tileScale*(selected?1.08:.94))
    }
  }
}
