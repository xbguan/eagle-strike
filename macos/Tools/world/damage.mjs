// Export the actual destroyed sites and vehicle wrecks from the shared game.
import {createRequire} from 'node:module'
import {deflateRawSync,inflateRawSync} from 'node:zlib'
import {writeFileSync,readFileSync} from 'node:fs'
import {missions} from '../../../html/campaign.mjs'
import {Scene} from '../../../html/node_modules/three/build/three.module.js'

const {createCanvas}=createRequire(import.meta.url)('@napi-rs/canvas')
const out=name=>new URL('../../Assets/World/Resources/FlightWorld/'+name+'.bytes',import.meta.url)
const canvas=createCanvas(1,1)
global.document={createElement:()=>canvas}
const {createTerrain}=await import('../../../html/terrain.mjs')
const scene=new Scene(), terrain=createTerrain(scene)
const pigment=x=>Math.min(255,Math.round(Math.sqrt(x*.5)*255))
function mesh(geometry,start,count,centre=0) {
  const {position:p,color:c,normal:n}=geometry.attributes
  const data=Buffer.alloc(count*12)
  for(let k=0;k<count;k++) {
    const i=start+k,j=k*12
    data.writeInt16LE(Math.round(p.getX(i)*16),j)
    data.writeInt16LE(Math.round(p.getY(i)*32),j+2)
    data.writeInt16LE(Math.round((-p.getZ(i)-centre)*16),j+4)
    data[j+6]=128+Math.round(n.getX(i)*127)
    data[j+7]=128+Math.round(n.getY(i)*127)
    data[j+8]=128-Math.round(n.getZ(i)*127)
    data[j+9]=pigment(c.getX(i))
    data[j+10]=pigment(c.getY(i))
    data[j+11]=pigment(c.getZ(i))
  }
  return data
}
function save(name,parts) {
  const bytes=Buffer.concat(parts), header=Buffer.alloc(4)
  header.writeUInt32LE(bytes.length)
  writeFileSync(out(name),Buffer.concat([header,deflateRawSync(bytes)]))
}
const types={}
// Keep the lower 24 bits for the local vertex offset, high byte describes the debris.
const kinds=['masonry','timber','metal','stack','tank','span','buoy']
for(const m of missions) {
  terrain.select(m)
  const route=inflateRawSync(readFileSync(out('route'+m.id)).subarray(4))
  let at=0
  const chunks=scene.children.filter(x=>x.userData.buildings)
  if(m.id===1) for(const kind of ['depot','tank','fort']) {
    terrain.destroy({type:'explode',ground:true,kind,x:0,y:400},0)
    const g=scene.children.at(-1).geometry
    save('wreck'+kind,[mesh(g,0,g.attributes.position.count)])
  }
  terrain.destroy({type:'blast',x:0,y:400,size:18000},0)
  const parts=[]
  for(const chunk of chunks) {
    const sites=chunk.userData.buildings
    const verts=route.readInt32LE(at+4), indices=route.readInt32LE(at+8)
    if(route.readInt32LE(at+12)!==sites.length)throw Error('Site count')
    at+=16
    for(const site of sites) {
      const {x,w,d,h,turn,kind,start,count}=site
      if(Math.fround(x)!==route.readFloatLE(at)||count!==route.readInt32LE(at+20)||count%3)throw Error('Site mismatch')
      const first=route.readInt32LE(at+16)
      const header=Buffer.alloc(24)
      for(const [j,v] of [w,d,h,turn].entries())header.writeFloatLE(v,j*4)
      const material=kinds.indexOf(kind)+1
      if(!material || first<0 || first>0xffffff)throw Error('Invalid debris material or offset')
      header.writeInt32LE(first+material*0x1000000,16)
      header.writeInt32LE(kind==='buoy'?0:count,20)
      parts.push(header)
      if(kind!=='buoy') parts.push(mesh(chunk.geometry,start,count,-site.z))
      types[kind]=(types[kind]||0)+1
      at+=24
    }
    at+=verts*13+indices*2
  }
  if(at!==route.length)throw Error('Route mismatch')
  save('damage'+m.id,parts)
  console.log(m.id,at)
}
console.log(types)
