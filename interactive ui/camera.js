import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const circle = Math.PI * 2
const smooth = T.MathUtils.smoothstep

function texture(width, height, paint) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d'), width, height)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

// The small bright pits and ridges catch light as the body rotates.
function grain(brushed) {
  const map = texture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#888'
    ctx.fillRect(0, 0, w, h)
    const count = brushed ? 5200 : 30000
    for (let i = 0; i < count; i++) {
      const shade = Math.round(Math.random()*180 + 35)
      ctx.fillStyle = 'rgb(' + shade + ' ' + shade + ' ' + shade + ')'
      const x = Math.random()*w
      const y = Math.random()*h
      if (brushed) ctx.fillRect(x, y, 90, .6)
      else {
        ctx.beginPath()
        ctx.ellipse(x, y, 2.3, 1.5, i, 0, circle)
        ctx.fill()
      }
    }
  })
  map.colorSpace = T.NoColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(1, 1)
  return map
}

function mesh(parent, geometry, material, x, y, z) {
  const part = new T.Mesh(geometry, material)
  part.position.set(x, y, z)
  parent.add(part)
  return part
}

function box(parent, finish, width, height, depth, x, y, z, radius=.018) {
  return mesh(parent, new RoundedBoxGeometry(width,height,depth,3,radius),finish,x,y,z)
}

function cylinder(parent, finish, radius, depth, x, y, z) {
  const part = mesh(parent, new T.CylinderGeometry(radius,radius,depth,80),finish,x,y,z)
  part.rotation.x = Math.PI/2
  return part
}

function ring(parent, finish, radius, depth, z) {
  return mesh(parent, new T.TorusGeometry(radius,depth,8,96),finish,0,0,z)
}

function lettering(parent, text, width, height, x, y, z, color) {
  const map = texture(1024, 160, ctx => {
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.font = 'bold 128px Arial'
    ctx.fillText(text,512,125,1000)
  })
  const finish = new T.MeshBasicMaterial({map,transparent:true,depthWrite:false})
  mesh(parent, new T.PlaneGeometry(width,height),finish,x,y,z)
}

// Each band of machined ridges uses one instanced draw call.
function ridges(parent, finish, radius, depth, count, z) {
  const tooth = new T.BoxGeometry(radius*3.4/count,.012,depth)
  const band = new T.InstancedMesh(tooth,finish,count)
  const matrix = new T.Matrix4()
  for (let i=0;i<count;i++) {
    const angle = i*circle/count
    matrix.makeRotationZ(angle)
    matrix.setPosition(-radius*Math.sin(angle),radius*Math.cos(angle),z)
    band.setMatrixAt(i,matrix)
  }
  parent.add(band)
}

function engravedFace() {
  const map = texture(1024,1024,ctx=>{
    ctx.translate(512,512)
    ctx.fillStyle='#24201e'
    ctx.fillRect(-512,-512,1024,1024)
    ctx.fillStyle='#f6e5cb'
    ctx.font='bold 38px Arial'
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    function arc(text, center) {
      ctx.save()
      ctx.rotate(center-(text.length-1)*.081/2)
      for (const letter of text) {
        ctx.fillText(letter,0,-440)
        ctx.rotate(.081)
      }
      ctx.restore()
    }
    arc('C I F R A D O   •   1 : 1.4',0)
    arc('35 mm   •   Ø 49   •   ASPH.',Math.PI)
    for (let i=0;i<120;i++) {
      ctx.rotate(circle/120)
      ctx.fillRect(0,-490,2,i%5===0?16:6)
    }
  })
  return new T.MeshStandardMaterial({map,roughness:.48,metalness:.23})
}

function glassFinish() {
  // View-dependent reflections on the convex optical surface.
  return new T.ShaderMaterial({
    transparent:true,
    depthWrite:false,
    vertexShader:`
      varying vec3 eye;
      varying vec3 surface;
      void main(){
        vec4 p = modelViewMatrix * vec4(position,1.);
        eye = -p.xyz;
        surface = normalMatrix * normal;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader:`
      varying vec3 eye;
      varying vec3 surface;
      void main(){
        vec3 n = normalize(surface);
        vec3 v = normalize(eye);
        vec3 r = reflect(-v,n);
        float edge = pow(1.-max(dot(n,v),0.),2.);
        float window = smoothstep(.98,1.,dot(r,normalize(vec3(-.92,.16,.45))));
        float strip = smoothstep(.986,1.,dot(r,normalize(vec3(-.42,-.65,.6))));
        float halo = smoothstep(.8,1.,dot(r,normalize(vec3(-.8,.07,.7))));
        float glow = pow(max(r.y,0.),3.);
        vec3 c = vec3(.013,.019,.025) + vec3(.11,.26,.22)*edge
               + vec3(.13,.08,.04)*glow + vec3(.86,.74,.58)*window
               + vec3(.39,.56,.54)*strip + vec3(.06,.038,.016)*halo;
        gl_FragColor = vec4(c,min(1.,.35+edge+window+strip));
        #include <colorspace_fragment>
      }`
  })
}

export function createCamera(root) {
  const body = new T.Group()
  root.add(body)
  const metal = (color,roughness=.32) => new T.MeshStandardMaterial({color,roughness,metalness:.78})
  const aluminum = metal(0xe2d5bf,.36)
  aluminum.bumpMap = grain(true)
  aluminum.bumpScale = .008
  const bronze = metal(0xc48b50)
  const chrome = metal(0xf6f1e8,.22)
  const dark = metal(0x302c28,.43)
  const rubber = new T.MeshStandardMaterial({color:0x171412,roughness:.65})
  const hide = grain(false)
  const leather = new T.MeshStandardMaterial({
    color:0x904e2b,roughness:.8,map:hide,bumpMap:hide,bumpScale:.19
  })
  const red = new T.MeshStandardMaterial({color:0xcb4121})
  const black = new T.MeshBasicMaterial({color:0x0a0909})

  // Rounded chassis and a separate leather wrap around the grip.
  box(body,dark,3.06,1.83,.72,0,0,0,.12)
  box(body,leather,3.09,1.34,.75,0,-.13,0,.085)
  box(body,aluminum,3.1,.39,.76,0,.735,0,.065)
  box(body,aluminum,3.1,.13,.76,0,-.857,0,.045)
  box(body,leather,.46,1.32,.43,1.31,-.13,.285,.115)
  box(body,dark,.03,1.22,.045,1.072,-.13,.371)
  lettering(body,'C I F R A D O',.83,.135,-.91,.74,.385,'#271a11')
  lettering(body,'C - 35',.36,.09,1.25,.74,.385,'#34251a')
  for(const side of [-1,1]) {
    const lug = ring(body,chrome,.078,.019,0)
    lug.position.set(side*1.575,.42,0)
    for(const y of [.864,-.855]){
      cylinder(body,dark,.022,.012,side*1.43,y,.38)
      box(body,aluminum,.028,.005,.003,side*1.43,y,.387)
    }
  }
  // Glass rangefinder windows and top controls.
  box(body,dark,.55,.275,.065,.666,.742,.386,.035)
  box(body,chrome,.486,.218,.025,.666,.742,.42)
  box(body,metal(0x192323,.1),.445,.19,.02,.666,.742,.438)
  box(body,metal(0x85867b),.38,.018,.005,.666,.806,.449)
  box(body,dark,.227,.212,.038,.105,.74,.39)
  box(body,metal(0x273737),.178,.16,.04,.105,.74,.399)
  cylinder(body,chrome,.084,.05,-.255,.737,.4)
  cylinder(body,black,.063,.058,-.255,.737,.408)
  const shutter = new T.Group()
  body.add(shutter)
  shutter.position.set(.66,.948,.09)
  shutter.rotation.x=-Math.PI/2
  cylinder(shutter,dark,.159,.052,0,0,0)
  cylinder(shutter,chrome,.124,.086,0,0,.04)
  cylinder(shutter,red,.092,.03,0,0,.092)
  const dials = []
  for (const x of [-1.16,1.17]){
    const dial = new T.Group()
    body.add(dial)
    dial.rotation.x=-Math.PI/2
    dial.position.set(x,.994,0)
    cylinder(dial,dark,.254,.115,0,0,0)
    ridges(dial,aluminum,.252,.104,70,0)
    cylinder(dial,aluminum,.252,.028,0,0,.069)
    cylinder(dial,dark,.207,.012,0,0,.088)
    ring(dial,chrome,.115,.005,.096)
    for(let i=0;i<12;i++){
      const angle = circle*i/12
      const mark=box(dial,i===0?red:aluminum,.014,.048,.005,.17*Math.sin(angle),.17*Math.cos(angle),.096)
      mark.rotation.z=-angle
    }
    dials.push(dial)
  }
  box(body,dark,.48,.046,.37,-.13,.946,-.07)
  for(const x of [-.34,.08])box(body,chrome,.072,.06,.36,x,.987,-.07)
  cylinder(body,chrome,.087,.051,.839,.276,.39)
  cylinder(body,red,.061,.051,.839,.276,.4)

  // The film gate, sensor and mount sit inside the lens axis.
  const axis=new T.Group()
  body.add(axis)
  axis.position.set(-.075,-.14,.38)
  cylinder(axis,dark,.732,.08,0,0,.02)
  cylinder(axis,black,.59,.06,0,0,.043)
  ring(axis,chrome,.657,.055,.058)
  for(let i=0;i<6;i++){
    const angle=i*circle/6
    cylinder(axis,dark,.024,.012,.65*Math.cos(angle),.65*Math.sin(angle),.113)
  }
  const sensor=new T.Group()
  axis.add(sensor)
  box(sensor,bronze,.787,.55,.047,0,0,0)
  box(sensor,dark,.743,.51,.038,0,0,.018)
  box(sensor,metal(0x466961,.18),.645,.43,.018,0,0,.04)

  const stages=[]
  const widths=[.15,.2,.12,.245,.16]
  const radii=[.65,.68,.617,.68,.644]
  let distance=.125
  function barrel(index){
    const group=new T.Group()
    axis.add(group)
    const radius=radii[index]
    const width=widths[index]
    const sleeve=mesh(group,new T.CylinderGeometry(radius,radius,width,96,1,true),index===0?bronze:dark,0,0,0)
    sleeve.rotation.x=Math.PI/2
    sleeve.material.side=T.DoubleSide
    const face=new T.RingGeometry(.455,radius,96)
    mesh(group,face,dark,0,0,-width/2).rotation.y=Math.PI
    mesh(group,face,index===4?engravedFace():dark,0,0,width/2)
    ring(group,index===2?bronze:chrome,radius,.009,width/2)
    ring(group,dark,radius,.012,-width/2)
    ring(group,bronze,.456,.008,width/2)
    if(index===1||index===3)ridges(group,rubber,radius+.004,width*.86,128,0)
    distance+=width/2
    stages.push({group,rest:distance})
    distance+=width/2+.008
    return group
  }
  const mount=barrel(0)
  cylinder(mount,metal(0x202421),.452,.03,0,0,0)
  const aperture=barrel(1)
  const blades=[]
  const blade=new T.Shape()
  blade.moveTo(-.08,.102)
  blade.lineTo(.076,.102)
  blade.lineTo(.35,.34)
  blade.quadraticCurveTo(.05,.59,-.19,.444)
  blade.closePath()
  const bladeGeometry=new T.ShapeGeometry(blade)
  for(let i=0;i<9;i++){
    const hinge=new T.Group()
    hinge.rotation.z=circle*i/9
    aperture.add(hinge)
    const leaf=mesh(hinge,bladeGeometry,i%2?dark:metal(0x46413d),0,0,.002*i)
    blades.push(leaf)
  }
  const scaleRing=barrel(2)
  const scale=texture(2048,80,(ctx,w,h)=>{
    ctx.fillStyle='#191613'
    ctx.fillRect(0,0,w,h)
    ctx.textAlign='center'
    ctx.font='bold 38px monospace'
    for(let i=0;i<24;i++){
      const x=(i+.5)*w/24
      ctx.fillStyle=i%4===0?'#f6ae54':'#fff5e4'
      ctx.fillText(['1.4','2','2.8','4','5.6','8','11','16'][i%8],x,48)
      ctx.fillRect(x,57,3,22)
    }
  })
  const band=mesh(scaleRing,new T.CylinderGeometry(.619,.619,.116,128,1,true),new T.MeshBasicMaterial({map:scale}),0,0,0)
  band.rotation.x=Math.PI/2
  const focus=barrel(3)
  ring(focus,bronze,.685,.01,.076)
  const front=barrel(4)
  const optical=glassFinish()
  for(const group of [focus,front]){
    const element=mesh(group,new T.SphereGeometry(.459,64,32),optical,0,0,-.008)
    element.scale.z=.23
    ring(group,rubber,.464,.014,.068)
    ring(group,chrome,.445,.005,.023)
  }
  ring(front,bronze,.633,.008,.082)

  function pose(progress,spread){
    shutter.position.y=.948-.048*Math.sin(Math.PI*smooth(progress,.12,.58))
    dials[0].rotation.z=progress*1.8
    dials[1].rotation.z=-progress*2.7
    sensor.position.z=.108+spread*.32
    for(const [i,stage] of stages.entries()){
      const slide=smooth(spread, .055*(4-i),1-.045*i)
      stage.group.position.z=stage.rest+slide*(.61+i*.33)
      stage.group.rotation.z=(i%2===0?1:-1)*slide*.35
    }
    focus.rotation.z+=smooth(progress,.1,1.1)*1.7
    for(const blade of blades){
      blade.position.y=.13*(1-smooth(progress,.19,.45)+smooth(progress,.48,1.3))
      blade.rotation.z=blade.position.y*2.5
    }
  }
  return {body,pose,axis,stages,radii}
}
