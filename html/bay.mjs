import * as T from 'three'
import { Parts } from './models.mjs'

const black=0x161d21, steel=0x485059, zinc=0x979e9d, amber=0xc08a34
const pi=Math.PI

// Bake concrete, the apron stencils and skylight lattice into one floor map.
function apron() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=2048
  const c=canvas.getContext('2d')
  let seed=79
  const random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
  c.translate(1024,1024)
  c.scale(8,8)
  for(let i=-5;i<5;i++) for(let j=-6;j<6;j++) {
    const x=i*27,z=j*24
    c.fillStyle='hsl(202 6% '+(45+random()*5)+'%)'
    c.fillRect(x,z,27,24)
    c.fillStyle='#1b20246b'
    c.fillRect(x,z,.17,24)
    c.fillRect(x,z,27,.18)
    c.fillStyle='#e0e4df47'
    c.fillRect(x+.18,z,.12,24)
    c.fillRect(x,z+.18,27,.12)
  }
  function spot(x,z,w,h,tint) {
    c.save()
    c.translate(x,z)
    c.scale(w,h)
    const shade=c.createRadialGradient(0,0,0,0,0,1)
    shade.addColorStop(0,tint)
    shade.addColorStop(1,'#1c222600')
    c.fillStyle=shade
    c.fillRect(-1,-1,2,2)
    c.restore()
  }
  for(let i=0;i<2000;i++) {
    const r=.25+random()**3*12
    spot(random()*220-100,random()*194-82,r,r*.78,i%4 ? '#211d1512' : '#f3e5c32a')
  }
  c.lineWidth=.9
  c.strokeStyle='#d5a54d'
  c.beginPath()
  c.arc(0,0,51,0,pi*2)
  c.stroke()
  c.save()
  for(let i=0;i<72;i++) {
    c.fillStyle=i%9 ? '#d1d4c8aa':'#f5c564'
    c.fillRect(-.24,52,.48,i%9 ? .9:3.4)
    c.rotate(pi/36)
  }
  c.restore()
  for(const s of [-1,1]) {
    c.fillStyle='#dad4b8b5'
    c.fillRect(s*55,-70,s*.47,180)
    c.fillRect(s*56,-70,s*.24,180)
    c.fillRect(1.8*s,-46,s*7,.6)
    c.fillStyle='#ddb35f'
    c.fillRect(-.47,32*s,.94,90*s)
    for(let j=0;j<7;j++) {
      c.fillRect(4.5*s,44+j*5,.58,2.8)
      c.fillRect(46*s,-.39,6*s,.78)
    }
  }
  c.textAlign='center'
  c.font='900 6px sans-serif'
  c.fillStyle='#eee7cbaa'
  c.fillText('B A Y    0 6',0,-39)
  for(let i=0;i<25;i++) {
    c.strokeStyle='#211d1510'
    c.lineWidth=.22+random()*1.1
    c.beginPath()
    c.arc(-64+random()*4,5+random()*8,44+(i%2)*25,-.66,1.6)
    c.stroke()
  }
  c.save()
  c.rotate(-.58)
  c.fillStyle='rgba(12,23,32,.34)'
  for(let x=-152;x<=152;x+=38) {
    c.fillRect(x,-170,1.9,340)
    c.fillRect(x+4,-170,.85,340)
    c.fillRect(x+18,-170,.55,340)
    c.beginPath()
    for(let j=-18;j<=18;j++) c.lineTo(x+(j%2 ? 4:1),j*9)
    c.strokeStyle=c.fillStyle
    c.lineWidth=.62
    c.stroke()
  }
  for(let z=-161;z<180;z+=35) c.fillRect(-160,z,320,1.22)
  c.restore()
  spot(-25,-14,76,57,'#fff0ba59')
  spot(0,0,37,19,'#080d136d')
  for(const [x,z] of [[-57,19],[59,-24],[-46,-43],[36,-48],[13,-52]]) spot(x,z,18,12,'#080b11c9')
  const pixels=c.getImageData(0,0,2048,2048)
  const data=pixels.data
  for(let i=0;i<data.length;i+=4) {
    const x=(i/4%2048-1024)/566,z=(Math.floor(i/8192)-1024)/505
    const shade=Math.max(0,Math.min(1,1.32-.56*x*x-.68*z*z))
    const noise=(random()-.52)*32
    data[i]=(data[i]+noise)*shade
    data[i+1]=(data[i+1]+noise)*shade
    data[i+2]=(data[i+2]+noise)*shade
  }
  c.putImageData(pixels,0,0)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  const deck=new T.Mesh(new T.PlaneGeometry(256,256),new T.MeshPhongMaterial({map,specular:0x0d0d0d,shininess:14}))
  deck.rotation.x=-pi/2
  deck.receiveShadow=true
  return deck
}

function shed(scene) {
  const b=new Parts(), light=new Parts()
  b.box(black,0,32,-65,308,65,2)
  for(let x=-120;x<=120;x+=24) {
    for(let i=0;i<16;i++) b.box(0x3e484e,x-11+i*1.5,7,-63.7,.74,14,.63)
    b.box(steel,x,2,-63,24,4,1)
    b.box(black,x,14,-63,24,.76,2)
    b.box(black,x,26,-63,24,.81,2)
    b.box(steel,x-12,20,-63,1,40,2)
    for(const z of [-62,-58]) b.box(0x364452,x-12,19,z,2,38,.69)
    for(let j=0;j<6;j++) b.box(steel,x-12,j*6+3,-60,.66,7,.61,0,j%2 ? .59:-.59)
    for(let i=0;i<6;i++) for(let j=0;j<3;j++) {
      light.box((i+j)%4===0 ? 0x879494:0xbccbce,x-10+i*4,16+j*3.6,-63.8,3.58,3.22,1)
    }
    b.box(black,x,11.9,-61.8,13,1.1,2.4)
    light.box(0xffdc96,x,11.54,-60.48,11.4,.69,1.14)
    b.box(amber,x-12,3.3,-57.4,1.82,6.5,.35)
    for(let i=0;i<3;i++) b.box(black,x-12,i*1.9+1,-57.15,2,.86,.15,0,0,-.38)
  }
  for(const [x,z,h] of [[-49,-45,2],[-37,-50,1],[-48,-35,1],[37,-46,2],[47,-43,1],[59,12,2],[-62,28,1],[26,-53,1]]) {
    for(let j=0;j<h;j++) {
      const y=j*8.2+4.15
      b.box(0x72573b,x,y,z,9.9,7.8,8)
      for(let k=-2;k<=2;k++) b.box(0x967959,x+k*2,y,z+4,1.87,7.55,.42)
      for(const s of [-1,1]) {
        b.box(0x352f25,x+s*3.36,y,z,.54,8.16,8.65)
        b.box(0xb28e64,x,y+s*3.56,z+4.42,10,.79,.44)
      }
      b.box(0x957653,x,y,z+4.47,10.85,.69,.41,0,0,.61)
    }
  }
  for(const [x,z] of [[-40,-40],[-36,-42],[18,-49],[57,3],[61,5],[-57,-6]]) {
    b.drum(0x823828,x,3.5,z,2.36,7)
    for(const y of [.3,2,5,6.9]) b.drum(y===5 ? amber : black,x,y,z,2.44,.34)
    b.drum(steel,x,7,z,2.22,.19)
    b.drum(black,x+1.4,7.16,z,.3,.24)
  }
  for(const [x,z] of [[-53,17],[53,-19]]) {
    for(const s of [-1,1]) for(const k of [-1,1]) {
      b.add(new T.CylinderGeometry(1.35,1.35,1.05,16),black,x+s*4,1.35,z+k*2.8,0,0,pi/2)
    }
    b.box(black,x,2.7,z,12,.68,8)
    b.box(0x872f23,x,5.7,z,11,5.8,7.3)
    for(let i=0;i<4;i++) {
      b.box(0xb13e24,x,3.91+i*1.28,z+3.72,10.52,1.1,.34)
      b.box(zinc,x,4.18+i*1.28,z+3.95,7.3,.21,.36)
    }
    b.box(steel,x,8.7,z,11.92,.41,7.76)
    for(let i=0;i<5;i++) b.box(zinc,x+3-i,9,z,.4,.28,4-i*.33,-.23)
    b.drum(amber,x-3,10,z,1.04,2.5)
    b.drum(black,x-3,11.31,z,.96,.18)
    b.add(new T.TorusGeometry(4,.24,6,28),black,x+4,.28,z+8,pi/2)
    b.add(new T.TorusGeometry(3.38,.24,6,28),black,x+4,.28,z+8,pi/2)
  }
  const structure=b.mount(scene,'shed',9)
  structure.castShadow=structure.receiveShadow=true
  const windows=light.mount(scene,'skylights')
  windows.material=new T.MeshBasicMaterial({vertexColors:true})
}

// The parked aircraft carries undercarriage, chocks and static propellers.
// Its geometry and paint are shared with the flight model.
function parked(template,id) {
  const stand=new T.Group()
  const aircraft=template.clone(true)
  aircraft.position.y=16
  aircraft.rotation.x=.18
  stand.add(aircraft)
  const p=new Parts()
  const wheel=(x,z,r,h)=>{
    const y=r
    for(const [size,width,color] of [[1,.64,black],[.63,.71,steel],[.42,.74,zinc],[.18,.83,black]]) {
      p.add(new T.CylinderGeometry(r*size,r*size,r*width,24),color,x,y,z,0,0,pi/2)
    }
    const arm=x+Math.sign(x||1)*r*.42
    p.drum(steel,arm,(h+y)/2,z,.48,h-y)
    p.drum(zinc,arm,y+2,z,.61,3.82)
    p.drum(black,arm,h-1.4,z,.81,3.4)
    if(r>2) {
      p.box(steel,arm,y+6,z+2,.59,11,.58,0,.41)
      p.box(amber,x,.84,z+r*.99,r*1.31,1.67,1.68)
      p.box(amber,x,.84,z-r*.99,r*1.31,1.67,1.68)
    }
  }
  for(const s of [-1,1]) wheel(s*(id>=4 ? 17 : 12),-9,id===1 ? 3.4:3.92,17)
  if(id===5) for(const s of [-1,1]) wheel(17*s,29,1.73,11)
  else wheel(0,29,1.73,11)
  p.mount(stand,'undercarriage')
  stand.traverse(n=>{
    if (!n.isMesh) return
    n.castShadow=!n.material.transparent
    n.receiveShadow=true
    if (n.name==='propeller') n.rotation.z=n.position.x>0 ? -.34:.31
  })
  return stand
}

export function createBay(renderer) {
  const scene=new T.Scene()
  scene.background=new T.Color(0x060a0e)
  const camera=new T.PerspectiveCamera(39,1,1,720)
  const sun=new T.DirectionalLight(0xffe6bf,3.65)
  sun.position.set(-97,142,68)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-89,right:89,top:89,bottom:-89,far:350})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(1536,1536)
  sun.shadow.radius=1.56
  sun.shadow.normalBias=.105
  sun.shadow.bias=-.00017
  sun.shadow.autoUpdate=false
  const rim=new T.DirectionalLight(0xb4d8ff,2.08)
  rim.position.set(58,27,-124)
  scene.add(apron(),sun,rim,new T.HemisphereLight(0xd8eaff,0x827870,1.41))
  shed(scene)
  for(const x of [-48,0,48]) {
    const lamp=new T.PointLight(0xffbc6d,230,27)
    lamp.position.set(x,10,-57)
    scene.add(lamp)
  }
  const frame=new T.WebGLRenderTarget(1,1,{samples:4,colorSpace:T.SRGBColorSpace})
  const focus=new T.Vector2()
  const post=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{image:{value:frame.texture},focus:{value:focus}},
    vertexShader:`
      varying vec2 p;
      void main(){
        p=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D image;
      uniform vec2 focus;
      varying vec2 p;
      void main(){
        vec3 c=texture2D(image,p).rgb;
        vec2 d=p-focus;
        float vignette=smoothstep(.055,.42,dot(d,d));
        c=max(c*1.17-.008,0.)*(1.-vignette*.74);
        c+=vec3(.005,.011,.017);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        float grain=fract(sin(dot(gl_FragCoord.xy,vec2(57.11,82.01)))*2143.39);
        gl_FragColor.rgb+=(grain-.5)*.028;
      }`
  }))
  post.frustumCulled=false
  const stands=new Map()
  let current,lastElevation,lastZoom
  function render(template,id,yaw,elevation,zoom) {
    if (!stands.has(template)) stands.set(template,parked(template,id))
    const stand=stands.get(template)
    const angle=pi-.64+yaw
    const {width,height}=renderer.domElement
    // A stationary display only needs the final pass, even on high-DPI screens.
    const moved=current!==stand || angle!==stand.rotation.y
    if(!moved && lastElevation===elevation && lastZoom===zoom && frame.width===width && frame.height===height) {
      renderer.render(post,camera)
      return
    }
    if(current!==stand) {
      if(current) scene.remove(current)
      current=stand
      scene.add(stand)
    }
    stand.rotation.y=angle
    sun.shadow.needsUpdate=moved
    lastElevation=elevation
    lastZoom=zoom
    const aspect=width/height
    const wide=aspect>=1.15
    const projected=[82,69,79,84,86,82][id]
    const span=wide ? Math.max(projected/.46,86*aspect) : Math.max(projected/.6,206*aspect)
    const h=span/aspect
    focus.set(wide ? .32:.5,wide ? .53:.74)
    // Off-axis framing leaves the controls on the right without skewing the model.
    const radius=h/(2*Math.tan(camera.fov*pi/360)*zoom)
    camera.position.set(0,16+radius*Math.sin(elevation),radius*Math.cos(elevation))
    camera.lookAt(0,16,0)
    camera.setViewOffset(width,height,width*(.5-focus.x),height*(focus.y-.5),width,height)
    frame.setSize(width,height)
    renderer.setRenderTarget(frame)
    renderer.render(scene,camera)
    renderer.setRenderTarget(null)
    renderer.render(post,camera)
  }
  function leave() {
    frame.setSize(1,1)
  }
  return {render,leave}
}
