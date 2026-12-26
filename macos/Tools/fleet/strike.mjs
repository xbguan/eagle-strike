// Original low-altitude assets in native flight coordinates: nose along -Z.
// Bake fittings into each moving joint, without a runtime geometry dependency.
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const output=new URL('../../Assets/Fleet/Resources/Airframes/',import.meta.url)
const iron=0x30363b,black=0x181d21,alloy=0x899297,gun=0x505963
const olive=0x636344,khaki=0x97875e,rust=0xa24329,amber=0xe7a12f,glass=0x46768f
const sides=[-1,1],tau=2*Math.PI
const add=(a,b)=>a.map((x,i)=>x+b[i])
const sub=(a,b)=>a.map((x,i)=>x-b[i])
const scale=(a,t)=>a.map(x=>x*t)
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u]
const unit=a=>scale(a,1/Math.hypot(...a))
const circle=(n,point)=>Array.from({length:n},(_,i)=>point(Math.cos(i*tau/n),Math.sin(i*tau/n)))
let parts=[],part
function joint(name,p=[0,0,0],parent=0,gloss=29) {
  part={name,p,parent:parts.length?parent:-1,gloss,vertices:[],indices:[]}
  return parts.push(part)-1
}
function face(rgb,...points) {
  const k=part.vertices.length
  const n=unit(cross(sub(points[1],points[0]),sub(points[2],points[0])))
  const color=[rgb>>16,(rgb>>8)&255,rgb&255,255]
  for(const p of points)part.vertices.push({p,n,color})
  for(let i=2;i<points.length;i++)part.indices.push(k,k+i-1,k+i)
}
function loft(rgb,rings) {
  const band=i=>Array.isArray(rgb)?rgb[i]:rgb
  face(band(0),...rings[0].slice().reverse())
  for(let i=1;i<rings.length;i++){
    const a=rings[i-1],b=rings[i]
    for(let j=0;j<a.length;j++){
      const next=(j+1)%a.length
      face(band(i-1),a[j],a[next],b[next],b[j])
    }
  }
  face(band(rings.length-2),...rings.at(-1))
}
function box(color,x,y,z,w,h,l) {
  loft(color,sides.map(d=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[x+u*w/2,y+v*h/2,z+d*l/2])))
}
function rod(color,a,b,r,n=8) {
  const axis=unit(sub(b,a)),u=unit(cross(axis,Math.abs(axis[1])>.8?[1,0,0]:[0,1,0]))
  const v=cross(axis,u)
  loft(color,[a,b].map(p=>circle(n,(c,s)=>add(p,add(scale(u,c*r),scale(v,s*r))))))
}
function shell(color,stations,n=16) {
  loft(color,stations.map(([z,y,w,h,x=0])=>circle(n,(c,s)=>[x+c*w,y+s*h,z])))
}

function diver(){
  joint('body')
  // Inverted gull wing. Spar elbows carry the fixed spats and dive brakes.
  const stations=[[3,-1,-19,13],[16,-6,-19,12],[20,-6,-18,11],[37,-2,-15,9],
    [43,-.6,-13.8,8],[46,.1,-13,7],[54,1.9,-11,6],[57,2.3,-8,4]]
  const wing=([x,y,fore,aft],d)=>[[0,0],[.82,.08],[1,.26],[.46,.72],[0,1],[-.46,.64],[-.58,.12]]
    .map(([h,t])=>[d*x,y+h*(aft-fore)*.092,fore+(aft-fore)*t])
  for(const d of sides){
    const foil=stations.map(s=>wing(s,d))
    const paint=[0x5b675f,0x394b45,0x5d675e,0x394b45,0xefe6cd,rust,0x491e18]
    loft(d<0?paint.reverse():paint,d<0?foil.reverse():foil)
    const fin=[[2,2,23,40],[14,2.3,28,41],[20,2.4,33,39]].map(s=>wing(s,d))
    loft(d<0?[rust,gun]:[gun,rust],d<0?fin.reverse():fin)
    rod(iron,[d*19,-5,-6],[d*19,-14,-8],1.6)
    shell(gun,[[-15,-14,1.3,2,d*19],[-10,-14,2.6,3.7,d*19],[-1,-14,1.2,1.6,d*19]],10)
    rod(black,[d*19-1.5,-15,-8],[d*19+1.5,-15,-8],3.35,12)
    rod(black,[d*11,-3,-16],[d*11,-3,-25],.79)
    rod(iron,[d*21,-4,7.5],[d*50,2,4.8],.34)
    for(let j=0;j<5;j++)box(iron,d*7,2,-27+j*2.1,1.6,1.7,1.2)
    box(amber,d*54,2.9,-5,1.5,.7,1.6)
  }
  shell([rust,amber,gun,0x384b45,0x5e6c62,0x3d4941,0xe6d2a5,rust,gun],
    [[-36,0,6.2,6],[-31,0,7,7],[-29,0,7,7],[-27,0,7,7],[-12,0,7.8,8],
      [5,0,7.6,7.5],[21,1,4.4,4],[23,1,4,3.8],[27,1,3.6,3.6],[42,2,1,1]])
  loft([gun,rust],[[25,3,1.5,2],[35,8,1.3,9],[41,7,.6,7]].map(([z,y,w,h])=>
    [[-w,y-h,z],[w,y-h,z],[w,y+h,z],[-w,y+h,z]]))
  const hood=[[-14,5,3.1,2],[-9,6,5.1,6],[1,6,5.1,6],[11,5,4.1,4],[16,4,2,2]]
  for(const [z,y,w,h] of hood.slice(1,-1))shell(iron,[[z-.38,y,w+.25,h+.23],[z+.38,y,w+.25,h+.23]],12)
  rod(iron,[0,12,2],[0,17,2],.49)
  rod(iron,[0,17,2],[0,16,35],.12,5)
  joint('canopy',[0,0,0],0,91)
  shell(glass,hood,12)
  joint('propeller',[0,0,-37])
  screw()
  joint('payload',[0,-9,-5])
  shell([amber,olive,iron],[[-11,0,.8,.8],[-8,0,2.5,2.5],[4,0,2,2],[10,0,.7,.7]],10)
  box(olive,0,0,8,7,.5,5)
  box(olive,0,0,8,.5,7,5)
  joint('brakes',[0,0,0])
  for(const d of sides)for(let j=0;j<3;j++)
    rod(j===0?amber:iron,[20*d,-4,j*1.5],[39*d,.2,j*1.5],.56,6)
  bake('diver')
}

function screw(){
  shell(amber,[[-6,0,.9,.9],[-3,0,3.9,3.9],[0,0,4.6,4.6]])
  for(let j=0;j<3;j++){
    const c=Math.cos(tau*j/3),s=Math.sin(tau*j/3)
    const blades=[3,7,11,14,15,16].map(r=>circle(8,(u,v)=>{
      const w=u*(r<14?1.45:1.22)
      return [r*c-w*s,r*s+w*c,(.53-.024*r)*w+.22*v]
    }))
    loft([gun,black,black,black,amber],blades)
  }
}

function minelayer(){
  joint('body')
  shell([alloy,gun,0x586674,gun,0xe3be81,rust,gun],
    [[-35,1,3,4],[-31,0,6,6],[-17,0,8,8],[4,0,8,8],[21,0,5,5],[23,0,5,5],[27,1,4,4],[40,2,2,2]])
  box(iron,0,7,-11,.8,1,17)
  for(const d of sides){
    const wing=[[2,1,-16,11],[20,2,-15,12],[44,3,-13,10],[48,3.3,-13,9],[59,4,-10,7],[63,4,-7,4]]
      .map(([x,y,fore,aft])=>[[0,0],[2,.1],[3,.27],[0,1],[-1,.84],[-2,.22]].map(([v,t])=>[x*d,y+v,fore+(aft-fore)*t]))
    const paint=[gun,0x71818a,0xe6d7bb,rust,iron]
    loft(d<0?paint.reverse():paint,d<0?wing.reverse():wing)
    shell([rust,black,gun,0x6a7579],[[-25,1,5,5],[-21,1,6,6],[-19,1,6,6],[-4,1,5,6],[11,1,2,2]]
      .map(s=>[...s,d*22]),12)
    box(gun,d*12,2,32,24,2,10)
    shell([gun,rust],[[25,4,1,3,d*18],[35,6,1.6,9,d*18],[39,6,1,7,d*18]],10)
    for(const x of [32,39])box(iron,d*x,0,4,1.3,5,16)
    rod(iron,[d*26,5.2,6],[d*55,5.1,4],.35)
  }
  joint('canopy',[0,0,0],0,90)
  shell(glass,[[-25,5,3,2],[-18,6,5.8,6],[-7,6,5,5],[-1,6,3,3]],12)
  for(const d of sides){
    joint('propeller',[d*22,1,-26])
    screw()
  }
  joint('payload',[0,-4,6])
  for(const d of sides){
    const x=d*35
    shell([gun,olive,amber,iron],[-4,-2,3,6,8].map((z,i)=>[z,0,i===0||i===4?2:5,i===0||i===4?2:5,x]),10)
    box(iron,x,0,9,12,1.4,5)
  }
  bake('minelayer')
}

function buoy(){
  joint('body')
  const rings=[[-6,7],[0,12],[4,13],[6,13],[12,10],[15,5]]
  loft([iron,gun,amber,gun,iron],rings.map(([y,r])=>circle(16,(c,s)=>[r*c,y,-r*s])))
  for(let i=0;i<8;i++){
    const dir=[Math.cos(tau*i/8),.28,Math.sin(tau*i/8)]
    rod(iron,add([0,4,0],scale(dir,11)),add([0,4,0],scale(dir,17)),1.2)
    rod(0xba7540,add([0,4,0],scale(dir,16)),add([0,4,0],scale(dir,18)),1.55)
  }
  joint('beacon',[0,15,0])
  rod(0xf55025,[0,0,0],[0,4,0],4.1,12)
  box(amber,0,1.8,6,2,1,6)
  bake('buoy')
}

function ambush(){
  joint('body')
  rod(0x4d4438,[0,-1,0],[0,4,0],36,20)
  rod(iron,[0,3,4],[0,13,4],19,16)
  for(const d of sides)for(let i=-2;i<=2;i++){
    box(i%2?olive:khaki,28*d,9,i*11,8,15,10)
    box(i%2?khaki:olive,i*10,6,27*d,9,9,9)
  }
  joint('turret',[0,14,4])
  rod(gun,[0,-2,0],[0,6,0],15,14)
  for(const d of sides){
    box(olive,d*9,9,1,11,13,20)
    rod(gun,[d*5.5,14.3,6],[d*5.5,14.3,-21],3.6,10)
    rod(iron,[d*5.5,14.3,-20],[d*5.5,14.3,-56],2,10)
    rod(alloy,[d*5.5,14.3,-53],[d*5.5,14.3,-57.75],2.5,10)
    rod(iron,[d*5.5,14.3,-57.75],[d*5.5,14.3,-57.82],1.4)
  }
  for(const d of sides){
    joint(d<0?'netL':'netR',[d*23,33,0])
    for(let i=0;i<4;i++)for(let j=0;j<9;j++){
      const x=-d*(i+.5)*5.74,z=(j-4)*6.5
      const camo=[0x777853,0x3a4a36,0x83734d,0x535a36][(i*3+j*j+i*j)%4]
      box(camo,x,Math.sin(i+j)*.7,z,5.46,.86,6.3)
    }
    for(const z of [-26,0,26])rod(iron,[0,-.71,z],[-23*d,-.71,z],.55)
  }
  bake('ambush')
}

function rangefinder(){
  joint('body')
  // Six-wheel tender, split bonnet, louvres, stabilisers and an optical bench.
  box(iron,0,4,0,26,5,51)
  box(olive,0,7,6,33,4,36)
  box(khaki,0,9,-20,21,8,14)
  box(black,0,9,-27.2,17,6,1)
  for(let x=-7;x<=7;x+=2)box(alloy,x,9,-28,.6,5,.5)
  box(olive,0,11,-10,30,10,12)
  box(glass,0,14,-16.1,26,5,1)
  box(iron,0,14,-16.8,.8,6,1)
  box(khaki,0,17,-10,31,2,13)
  for(const d of sides){
    for(const z of [-18,6,17]){
      rod(black,[d*12,4,z],[d*17,4,z],5,12)
      rod(gun,[d*17,4,z],[d*17.5,4,z],2.7)
    }
    rod(amber,[d*11,10,-27],[d*11,10,-28.5],1.5)
    box(olive,d*14,10,10,5,4,25)
    for(const z of [1,19]){
      rod(gun,[d*14,8,z],[d*24,2,z],1.1)
      rod(iron,[d*24,0,z],[d*24,2,z],3)
    }
  }
  rod(iron,[0,8,9],[0,12,9],11,16)
  const turret=joint('turret',[0,12,9])
  rod(olive,[0,0,0],[0,2,0],10,16)
  for(const d of sides){
    box(olive,d*10,7,0,2.5,13,5)
    rod(gun,[d*9,12,0],[d*12,12,0],3)
  }
  const lamp=joint('reflector',[0,12,0],turret)
  shell([iron,khaki,olive,gun],[[-9,0,9.5,9.5],[-7,0,10,10],[-5,0,9,9],[6,0,8,8],[9,0,5,5]],20)
  rod(gun,[-18,1,5],[18,1,5],1.5)
  for(const d of sides)rod(black,[17*d,1,2],[17*d,1,7],2)
  joint('lens',[0,0,0],lamp,75)
  shell(0xffe9af,[[-9.6,0,6,6],[-9.2,0,8.3,8.3]],20)
  bake('rangefinder')
}

function cutter(){
  joint('body')
  // Thin planing hull, deep keel, stepped forecastle and stern engine vents.
  const stations=[[-44,.65,9],[-32,9,7.4],[-20,13,6.5],[-6,15,6],[14,15,6],[36,13,5],[41,11,5]]
  const hull=(y,h,w)=>stations.map(([z,r,top])=>[
    [-r*w,top+y,z],[-r*w*.78,top+y-h,z],[r*w*.78,top+y-h,z],[r*w,top+y,z]])
  loft(0x394955,hull(-1,11,1))
  loft(rust,hull(-.35,1.3,1.02))
  loft(0x938879,hull(0,.5,1))
  box(gun,0,9,5,17,8,14)
  box(glass,0,14,4,16,4,12)
  box(0x9a9b8c,0,16,4,18,1.2,14)
  box(iron,0,14,-2.3,.7,4,1)
  box(iron,0,6.4,27,17,1,18)
  for(let i=0;i<8;i++)box(gun,0,7,20+i*2,16,.9,1)
  rod(iron,[0,15,7],[0,27,8],.6)
  rod(alloy,[-5,24,8],[5,24,8],.44)
  for(const d of sides){
    rod(olive,[d*11,8,0],[d*11,8,27],2.45,10)
    for(const z of [4,21])rod(iron,[d*11,8,z],[d*11,8,z+1],2.69)
    rod(iron,[d*11,6,-12],[d*11,11,-12],.48)
    rod(iron,[d*8,7,-29],[d*8,11,-29],.48)
    rod(alloy,[d*11,11,-12],[d*8,11,-29],.42)
    rod(alloy,[d*8,11,-29],[0,11,-42],.42)
    box(rust,d*5,16.8,4,1.4,1,12)
  }
  rod(iron,[0,6,-14],[0,8,-14],8,14)
  joint('turret',[0,8,-14])
  rod(gun,[0,0,0],[0,3,0],6,12)
  for(const d of sides){
    box(iron,d*2.2,4,0,3.6,3.1,8)
    box(khaki,d*5.1,4,1,2,3.5,5)
    rod(black,[d*2.2,4,-3],[d*2.2,4,-13],.79)
    rod(alloy,[d*2.2,4,-12],[d*2.2,4,-14],1.12)
  }
  bake('cutter')
}

// FlightFleet's little-endian stream: interleaved position, normal, colour, UV.
function bake(key) {
  const bytes=Buffer.alloc(1024*1024)
  let k=0
  const integer=v=>{k=bytes.writeInt32LE(v,k)}
  const number=v=>{assert(Number.isFinite(v));k=bytes.writeFloatLE(v,k)}
  integer(parts.length)
  for(const {name,p,parent,vertices,indices,gloss} of parts){
    assert(vertices.length<65536)
    bytes[k++]=name.length
    k+=bytes.write(name,k)
    integer(parent)
    for(const v of [...p,0,0,0,1,1,1,1])number(v)
    integer(vertices.length)
    integer(indices.length)
    number(1)
    number(gloss)
    integer(name==='body'?1:0)
    for(const {p,n,color} of vertices){
      for(const v of [...p,...n])number(v)
      for(const b of color)bytes[k++]=b
      number(.5+p[0]/128)
      number(.5-p[2]/105)
    }
    for(const i of indices)k=bytes.writeUInt16LE(i,k)
  }
  writeFileSync(new URL(key+'.bytes',output),bytes.subarray(0,k))
  console.log(key,parts.length,'draws',parts.reduce((n,p)=>n+p.indices.length/3,0),'triangles')
  parts=[]
}

diver()
rangefinder()
cutter()
minelayer()
buoy()
ambush()
