// Offline export of the project's own HTML terrain, in mission coordinates.
// Run with NODE_PATH pointing at the local @napi-rs/canvas package root.
import {createRequire} from 'node:module'
import {deflateRawSync} from 'node:zlib'
import {writeFileSync,copyFileSync} from 'node:fs'
import {missions} from '../../../html/campaign.mjs'
import {Scene} from '../../../html/node_modules/three/build/three.module.js'

const require=createRequire(import.meta.url)
const {createCanvas}=require('@napi-rs/canvas')
const out=name=>new URL('../../Assets/World/Resources/FlightWorld/'+name,import.meta.url)
const districts=createCanvas(1,1)
global.document={createElement:()=>districts}
const {createTerrain,depth}=await import('../../../html/terrain.mjs')
const scene=new Scene()
const terrain=createTerrain(scene)
copyFileSync(new URL('../../../html/coast.png',import.meta.url),out('cover.png'))
const byte=x=>Math.min(255,Math.max(0,Math.round(x)))
const pigment=x=>byte(Math.sqrt(x*.5)*255)
const paint=createCanvas(768,4096)
const ctx=paint.getContext('2d')
const args=process.argv.slice(2).map(Number)
for(const m of missions){
  if(args.length && !args.includes(m.id)) continue
  terrain.select(m)
  ctx.clearRect(0,0,768,4096)
  ctx.drawImage(districts,0,0,768,4096)
  writeFileSync(out('roads'+m.id+'.png'),paint.toBuffer('image/png'))
  const chunks=scene.children.filter(x=>x.userData.buildings)
  if(chunks.length!==10)throw Error('Missing route')
  const parts=[]
  let count=0
  for(const [i,chunk] of chunks.entries()){
    // Store signed local coordinates to preserve precision over the entire loop.
    const centre=Math.round((i*1024-128)/depth)
    const data=Buffer.alloc(1024*1024*6)
    const coords=new Map(), index=[]
    let n=0
    function pack(geo,kind,extra){
      const {position,normal,color,uv}=geo.attributes
      for(let k=0;k<position.count;k++){
        const mode=kind===0 && k>=geo.groups[0].count ? 1 : kind
        const x=Math.round(position.getX(k)*(extra?.scale.x||1)*16)
        const h=Math.round(position.getY(k)*32)
        const z=Math.round((-(position.getZ(k)*(extra?.scale.z||1)+(extra?.position.z||0))-centre)*16)
        const key=x*1e5+z
        if(!mode && coords.has(key)) {index.push(coords.get(key));continue}
        if(!mode)coords.set(key,n)
        index.push(n)
        const p=n++*13
        data.writeInt16LE(x,p)
        data.writeInt16LE(h,p+2)
        data.writeInt16LE(z,p+4)
        data[p+6]=byte(128+normal.getX(k)*127)
        data[p+7]=byte(128+normal.getY(k)*127)
        data[p+8]=byte(128-normal.getZ(k)*127)
        data[p+9]=pigment(color.getX(k))
        data[p+10]=pigment(color.getY(k))
        data[p+11]=pigment(color.getZ(k))
        // Vegetation cards store corner and tile indices in one byte.
        const corner=[0,1,3,3,2,0][k%6]
        data[p+12]=mode!==2 ? mode : 16+corner+4*(Math.round(uv.getX(k)*4)-(corner&1))+16*(Math.round(uv.getY(k)*4)-(corner>>1))
      }
    }
    pack(chunk.geometry,0)
    for(const child of chunk.children)pack(child.geometry,child.geometry===chunk.userData.canopy?2:1,child)
    const sites=chunk.userData.buildings
    const info=Buffer.alloc(16+sites.length*24)
    for(const [j,v]of[centre,n,index.length,sites.length].entries())info.writeInt32LE(v,4*j)
    if(n>=65536)throw Error('Index overflow '+m.id+' '+i+' '+n)
    for(const [j,b]of sites.entries()){
      const base=16+j*24
      for(const [k,v]of[b.x,b.y,-b.z,Math.hypot(b.w,b.d)*.42].entries())info.writeFloatLE(v,base+4*k)
      const start=index[b.start]
      if(index[b.start+b.count-1]!==start+b.count-1)throw Error('Damaged geometry overlaps')
      info.writeInt32LE(start,base+16)
      info.writeInt32LE(b.count,base+20)
    }
    count+=n
    parts.push(info,data.subarray(0,n*13),Buffer.from(Uint16Array.from(index).buffer))
  }
  const bytes=Buffer.concat(parts)
  const length=Buffer.alloc(4)
  length.writeUInt32LE(bytes.length)
  const file=Buffer.concat([length,deflateRawSync(bytes,{level:4})])
  writeFileSync(out('route'+m.id+'.bytes'),file)
  console.log(m.id,m.theme,count,file.length)
}
