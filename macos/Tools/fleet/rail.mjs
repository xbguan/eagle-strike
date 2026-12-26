// Low draw-call rolling stock for the two railway sorties.
// Coordinates are already in the player's left-handed mesh space.
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const folder=new URL('../../Assets/Fleet/Resources/Airframes/',import.meta.url)
const steel=0x616767, light=0x9d9c8a, dark=0x262d2f, iron=0x42474a, rust=0x774537, sand=0xb2996b
const shadow=0x191e1e, red=0x9d342b, slate=0x4a5554
let parts=[],points=[],faces=[]
const sub=(a,b)=>a.map((x,i)=>x-b[i])
const add=(a,b)=>a.map((x,i)=>x+b[i])
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
function face(v,c){
  const n=cross(sub(v[1],v[0]),sub(v[2],v[0]))
  const l=Math.hypot(...n)
  assert(l>0)
  const start=points.length
  for(const p of v)points.push([...p,...n.map(x=>x/l),c])
  for(let i=2;i<v.length;i++)faces.push(start,start+i-1,start+i)
}
function box(x,y,z,w,h,d,c){
  const signs=[-1,1]
  const p=signs.flatMap(i=>signs.flatMap(j=>signs.map(k=>[x+i*w/2,y+j*h/2,z+k*d/2])))
  for(const f of [[0,1,3,2],[4,6,7,5],[0,4,5,1],[2,3,7,6],[1,5,7,3],[0,2,6,4]])face(f.map(i=>p[i]),c)
}
// Parallel rings around the selected axle. Taper the upper flange independently.
function drum(x,y,z,r,height,c,axis=1,N=12,r2=r){
  const rings=[r,r2].map((radius,side)=>Array.from({length:N},(_,i)=>{
    const a=i*2*Math.PI/N
    const p=[0,0,0]
    p[(axis+1)%3]=radius*Math.cos(a)
    p[(axis+2)%3]=radius*Math.sin(a)
    p[axis]=(side-.5)*height
    return add(p,[x,y,z])
  }))
  const [a,b]=rings
  for(let i=0;i<N;i++){
    const k=(i+1)%N
    face([a[i],a[k],b[k],b[i]],c)
  }
  face([...a].reverse(),c)
  face(b,c)
}
function node(name,parent=-1,pos=[0,0,0]){
  const title=Buffer.from(name)
  assert(points.length<65536&&title.length<128)
  const block=Buffer.alloc(1+title.length+64+points.length*36+faces.length*2)
  block[0]=title.length
  let cursor=1+title.copy(block,1)
  const int=v=>cursor=block.writeInt32LE(v,cursor)
  const real=v=>cursor=block.writeFloatLE(v,cursor)
  int(parent)
  for(const n of [...pos,0,0,0,1,1,1,1])real(n)
  int(points.length)
  int(faces.length)
  real(1)
  real(22)
  int(0)
  for(const p of points){
    for(let i=0;i<6;i++)real(p[i])
    for(const shift of [16,8,0])block[cursor++]=p[6]>>shift&255
    block[cursor++]=255
    real(0)
    real(0)
  }
  for(const i of faces)cursor=block.writeUInt16LE(i,cursor)
  assert.equal(cursor,block.length)
  parts.push(block)
  points=[]
  faces=[]
}
function save(key){
  const header=Buffer.alloc(4)
  header.writeInt32LE(parts.length)
  const data=Buffer.concat([header,...parts])
  writeFileSync(new URL(key+'.bytes',folder),data)
  console.log(key,parts.length,data.length)
  parts=[]
}

// A single draw for the full track: dark ballast, staggered sleepers and steel heads.
const halfGauge=17,head=3.5,headHeight=.7,wheel=6
const axle=head+headHeight*.5+wheel
box(0,-1,0,1710,2,59,0x48453d)
for(let i=-53;i<=53;i++){
  box(i*16,.3,0,8,1.8,49,i%3===0?0x645445:0x524538)
  for(const s of [-1,1])box(i*16,1.2,s*halfGauge,6,1,6,rust)
}
for(const s of [-1,1]){
  box(0,2,s*halfGauge,1710,2.7,3,dark)
  box(0,head,s*halfGauge,1710,headHeight,2.1,light)
}
node('body')
save('railBed')

for(const engine of [true,false]){
  box(0,11,0,77,9,39,dark)
  box(0,17,0,79,4,48,iron)
  for(const side of [-1,1]){
    box(side*38,11,0,6,5,9,iron)
    for(const x of [-28,-10,10,28]){
      drum(x,axle,side*halfGauge,wheel,4,shadow,2)
      drum(x,axle,side*19,4,2,rust,2)
      drum(x,axle,side*20,1.8,2,light,2,6)
    }
    box(0,axle,side*21,61,1.85,1.5,steel)
    box(0,13,side*22,78,3,1.5,slate)
    for(let x=-34;x<=35;x+=8)box(x,16,side*24,1.3,2,1.1,light)
    for(const x of [-36,36])box(x,19,side*20,4,1.4,8,red)
  }
  if(engine){
    // The gun behind the engine sweeps 58.2 units from its pivot. Keep a
    // low coal bunker beneath that arc, with the cab ahead of the breech.
    const cab=-5
    box(-27,21,0,20,4.4,34,iron)
    for(const side of [-1,1]){
      box(-27,22,side*16,20,4.5,1.2,steel)
      box(-27+side*9.5,22,0,1,4.5,32,steel)
    }
    for(let i=-2;i<=2;i++)box(-27,23.5,i*5.8,18,1+(i*i%3)*.35,5.5,shadow)
    drum(19,29,0,12,30,slate,0,16)
    for(const x of [8,18,32])drum(x,29,0,12.6,1.6,steel,0,16)
    drum(34,29,0,10,2,dark,0,16)
    drum(35,29,0,6,1,iron,0,12)
    box(cab,30,0,23,23,35,slate)
    box(cab,42,0,26,2,38,dark)
    box(cab,43,0,23,1,36,steel)
    for(const side of [-1,1]){
      for(const x of [cab-5,cab+4])box(x,35,side*17.7,6,6,1,shadow)
      box(20,23,side*15,29,7,5,steel)
      drum(20,28,side*14,1.15,28,sand,0,6)
      box(36,20,side*12,3,3,4,sand)
    }
    drum(24,44,0,5,10,iron,1,12,6.4)
    drum(24,49,0,6.5,2,steel)
    drum(24,50.1,0,5,.4,shadow)
    drum(12,41,0,5,4,dark)
    box(cab,44,0,12,1,16,iron)
    for(let i=-6;i<=6;i+=3)box(cab,45,i,11,1,1,dark)
  }else{
    drum(0,20,0,21,4,dark,1,12)
    for(const x of [-30,30])for(const z of [-12,0,12]){
      box(x,21,z,12,4.6,10,slate)
      box(x,23.5,z,10,.86,8,iron)
      box(x+2,24,z,1,.72,9,sand)
    }
  }
  node('body')
  if(!engine){
    drum(0,4,0,19,8,slate,1,10,16)
    drum(0,8,0,16,2,steel,1,10)
    drum(0,11,10,5.5,5,dark)
    drum(0,14,10,4.5,1,slate)
    node('turret',0,[0,21,4])
    // Trunnion axis at the actual bore centre (21 + 7.3). Elevation
    // rotates just the linked tubes, leaving the turret ring horizontal.
    for(const x of [-5.5,5.5]){
      box(x,2.7,0,9,7,22,iron)
      drum(x,0,-22.5,3,27,steel,2,8)
      drum(x,0,-44,1.65,18,dark,2,8)
      drum(x,0,-55.1,2.5,5,iron,2,8)
      drum(x,0,-57.65,1.4,.2,shadow,2,8)
      box(x,6.7,5,8,1,2,sand)
    }
    node('cradle',1,[0,7.3,0])
  }
  save(engine?'railEngine':'railGun')
}
