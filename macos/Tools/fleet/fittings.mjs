// Baked Blender parts share the original material and joint. No extra renderers.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Quaternion, Vector3} from '../../../html/node_modules/three/build/three.module.js'
const parts=JSON.parse(readFileSync(new URL('machining.json',import.meta.url)))

function fitting(name) {
  const [vertices,indices]=parts[name]
  const mesh=new BufferGeometry()
  const attr=(key,values)=>mesh.setAttribute(key,new Float32BufferAttribute(values,3))
  attr('position',vertices.flatMap(v=>v.slice(0,3)))
  attr('normal',vertices.flatMap(v=>v.slice(3,6)))
  attr('color',vertices.flatMap(v=>new Color(v[6]).toArray()))
  mesh.setIndex(indices)
  return mesh
}

function merge(target,extras,skipBoxes=0) {
  const first=skipBoxes*24
  const indices=Array.from(target.index.array.slice(skipBoxes*36),v=>v-first)
  assert(indices.every(v=>v>=0))
  let offset=target.attributes.position.count-first
  for(const part of extras){
    for(const i of part.index.array)indices.push(i+offset)
    offset+=part.attributes.position.count
  }
  target.setIndex(indices)
  for(const [key,a] of Object.entries(target.attributes)){
    const stream=Array.from(a.array.slice(first*a.itemSize))
    for(const part of extras){
      if(key==='uv'){
        // Unpainted fittings use the neutral corner of the original skin.
        for(let j=0;j<part.attributes.position.count;j++)stream.push(.025,.975)
      }else stream.push(...part.attributes[key].array)
    }
    target.setAttribute(key,new Float32BufferAttribute(stream,a.itemSize))
  }
}

function rod(start,end,radius,color) {
  const p=new Vector3(...start),q=new Vector3(...end)
  const axis=q.clone().sub(p)
  const mesh=new CylinderGeometry(radius,radius,axis.length(),6)
  const rgb=new Color(color).toArray()
  mesh.setAttribute('color',new Float32BufferAttribute(Array(mesh.attributes.position.count).fill(rgb).flat(),3))
  mesh.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0,1,0),axis.normalize()))
  mesh.translate(...p.lerp(q,.5).toArray())
  return mesh
}

// A fixed, earth-backed parapet and a separately traversing twin AA mount.
// The fire director revolves independently above the barrel sweep.
export function emplacement(root,Parts,light) {
  const hull=root.getObjectByName('body')
  const scanner=root.getObjectByName('scanner')
  const pit=new Parts(),gun=new Parts()
  const dark=0x252a2b,steel=0x889597,olive=0x555942
  if(light){
    // Two staggered rows of sandbags and a low earthwork.
    pit.drum(0x544735,0,3,0,41,6,38,0,12)
    pit.drum(dark,0,6,0,30,2)
    for(let i=0;i<28;i++){
      const a=i*Math.PI/14
      pit.box(i%3?0x93815b:0x706a45,33*Math.sin(a),8+5*(i%2),33*Math.cos(a),14,6,9,a)
    }
    pit.drum(olive,0,8,-4,19,4)
  } else {
    pit.drum(0x656356,0,5,0,41,10,40,0,8)
    pit.drum(0xa29c8b,0,11,0,40,4,39,0,8)
    pit.drum(dark,0,13,0,31,2)
    for(let i=0;i<8;i++){
      const a=(i+.5)*Math.PI/4,x=34*Math.sin(a),z=34*Math.cos(a)
      pit.box(i%2?0x726e60:0x625f51,x,17,z,27,10,9,a)
      pit.box(0xb0aa96,x,22,z,26,2,9,a)
      pit.box(i%2?olive:0x985134,x,23.2,z,12,1,7,a)
    }
    pit.drum(steel,0,15,-4,22,3)
  }
  // Retain the weathered concrete finish when replacing the baked gun.
  const base=pit.mount(hull.parent,'body')
  base.material=hull.material
  hull.removeFromParent()
  const p=base.geometry.attributes.position,uv=[]
  for(let i=0;i<p.count;i++)uv.push(.5+p.getX(i)/132,.5-p.getZ(i)/132)
  base.geometry.setAttribute('uv',new Float32BufferAttribute(uv,2))
  if(light){
    gun.drum(dark,0,3,0,16,5,15,0,10)
    // Operator, split shield and two offset ammunition feeds.
    gun.box(olive,0,8,-12,13,11,8)
    gun.drum(0xba916e,0,14,-11,3,4,3,0,8)
    gun.drum(dark,0,16,-11,4,1,4,0,8)
    gun.drum(0x75806b,0,18,-11,3.9,3,2,0,8)
    for(const s of [-1,1]){
      gun.box(0x767b64,s*11,10,7,9,14,2,-s*.26,.25)
      gun.box(olive,s*6,11,-6,3,4,10)
      gun.box(0x846839,s*10,8,0,6,9,8)
      gun.box(steel,s*4,10,0,5,6,17)
      gun.drum(dark,s*4,10,19,2,24,1.8,Math.PI/2,8)
      gun.drum(steel,s*4,10,35,1.4,12,1.4,Math.PI/2,8)
      gun.drum(dark,s*4,10,41,1.8,4,2,Math.PI/2,8)
      for(let i=0;i<4;i++)gun.box(0xd1a25d,s*(6+i*1.3),13,0,.85,1,4)
    }
    gun.mount(base.parent,'turret').position.set(0,10,-4)
    return
  }
  gun.drum(dark,0,4,0,21,5)
  gun.drum(olive,0,8,0,18,6,17,0,10)
  gun.box(0x414945,0,14,0,18,13,23)
  gun.box(steel,0,21,0,15,1,18)
  for(const s of [-1,1]){
    // Helmeted gun crew behind the sloped shield, with ammunition lockers.
    gun.box(olive,s*13,14,-5,8,11,8)
    gun.drum(0xb39072,s*13,20,-4,2.6,4,2.6,0,8)
    gun.drum(dark,s*13,22,-4,3.8,1,4,0,8)
    gun.drum(0x717864,s*13,23,-4,3.4,2.5,2,0,8)
    gun.box(0x6e7664,s*15,15,7,12,16,3,-s*.25,.17)
    gun.box(0x957852,s*12,12,-14,10,6,7)
    gun.box(0xc1aa7d,s*12,15,-14,1.5,1,7)
    // Local tip centres (±5.5,14.3,57.75) match the projected fire origin.
    for(const [z,length,r,color] of [[15,17,3.9,dark],[35,24,2.4,steel],[48,4,2.8,0xc87a36],[53.75,8,3,dark]])
      gun.drum(color,s*5.5,14.3,z,r,length,r,Math.PI/2,8)
  }
  if(scanner)gun.drum(steel,0,26,-12,2,23)
  const joint=gun.mount(base.parent,'turret')
  joint.position.set(0,14,-4)
  if(scanner){
    joint.add(scanner)
    scanner.position.set(0,41,-12)
  }
}

export function refine(key,root) {
  const player=key.startsWith('player-')
  const id=player ? Number(key.split('-')[1]) : -1
  const extra=[]
  root.traverse(node=>{
    if(node.name!=='propeller')return
    const r=node.userData.radius
    const mesh=node.geometry
    // Only the six flat rectangular blade sections are replaced. Keep the
    // spinner, central shaft, paint and moving pivot exactly as modelled.
    assert.equal(mesh.index.array.slice(0,216).every(i=>i<144),true)
    merge(mesh,[0,1,2].map(i=>fitting('blade').scale(r,r,r).rotateZ(i*Math.PI*2/3)),6)
    const x=node.position.x
    // Cowl crown, scoop width, height, length and leading lip position.
    const profile=player ? [
      [6.57,1.86,.95,6.5,-29.7],[4.59,1.45,.84,6,-29.4],
      [6.48,1.75,.9,6.6,-29.8],[7.15,2.08,1.1,7,-29.9],
      [5.46,1.62,.85,6,-23.3],[5.46,1.62,.85,6,-23.3]
    ][id] : key==='fighter' ? [6.95,1.99,1.1,6.2,-28.6]
      : key==='bomber' ? [5.05,1.6,.85,5.9,-21.4] : null
    if(profile){
      const [y,w,h,l,z]=profile
      extra.push(fitting('scoop').scale(w,h,l).translate(x,y,z))
    }
    if(key==='boss') {
      // Raised exhaust lips and recessed bores on the four engine nacelles.
      const y=Math.abs(x)>80 ? 5 : 1
      const z=node.position.z+4
      for(const side of [-1,1]){
        const dx=x+side*10
        extra.push(rod([dx,y+9,z+32],[dx,y+9,z+34],1.97,0x8a6755))
        extra.push(rod([dx,y+9,z+34],[dx,y+9,z+34.17],1.36,0x1c1917))
      }
    }
  })
  if(player) {
    const mast=[0,9.95,11.69]
    const tails=id===5 ? [[17,14,35],[-17,14,35]] : [[0,13.5,32]]
    for(const tip of tails){
      const socket=new Vector3(...mast).lerp(new Vector3(...tip),.1).toArray()
      extra.push(rod(mast,socket,.112,0xa69067),rod(socket,tip,.044,0x22272a))
    }
  }
  if(extra.length)merge(root.getObjectByName('body').geometry,extra)
}
