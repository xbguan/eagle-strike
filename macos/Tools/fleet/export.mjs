// Offline conversion of the original procedural meshes. The player has no web runtime.
import {refine,emplacement} from './fittings.mjs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const require=createRequire(import.meta.url)
const canvasPath=require.resolve('@napi-rs/canvas',{paths:[
  fileURLToPath(new URL('.',import.meta.url)),
  homedir()+'/.cache/codex-runtimes/codex-primary-runtime/dependencies/node'
]})
const {createCanvas}=require(canvasPath)
globalThis.document={createElement:()=>createCanvas(2,2)}
const {makeModel,Parts}=await import('../../../html/models.mjs')
const {depot}=await import('../../../html/terrain.mjs')
const {fleet,paints}=await import('../../../html/hangar.mjs')
const output=new URL('../../Assets/Fleet/Resources/Airframes/',import.meta.url)
mkdirSync(output,{recursive:true})

let triangles=0,models=0
function save(key,root) {
  if(key==='fort'||key==='director'||key==='twinMG')emplacement(root,Parts,key==='twinMG')
  refine(key,root)
  const nodes=[]
  const chunks=[]
  const addValue=(value,type='float')=>{
    const b=Buffer.alloc(4)
    assert(Number.isFinite(value))
    if(type==='int')b.writeInt32LE(value)
    else b.writeFloatLE(value)
    chunks.push(b)
  }
  const integer=v=>addValue(v,'int')
  root.traverse(n=>nodes.push(n))
  integer(nodes.length)
  for(const node of nodes) {
    const {position:p,quaternion:q,scale:s,geometry:g,material:m}=node
    const name=Buffer.from(node.name || (g ? 'body' : 'frame'))
    assert(name.length<128)
    chunks.push(Buffer.from([name.length]),name)
    integer(nodes.indexOf(node.parent))
    // Mirror both local geometry and hierarchy, including the rotor pivots.
    for(const v of [p.x,p.y,-p.z,-q.x,-q.y,q.z,q.w,s.x,s.y,s.z])addValue(v)
    if(!g){integer(0);continue}
    const {position,normal,color,uv}=g.attributes
    const count=position.count, indices=g.index?.array, size=indices?.length??count
    assert(count<65536 && size%3===0 && count===color.count && count===normal.count)
    integer(count)
    integer(size)
    addValue(m.opacity)
    addValue(m.shininess??10)
    const image=node.name==='body' && m.map?.image
    integer(image ? 1 : 0)
    if(image)writeFileSync(new URL(key+'-skin.jpg',output),image.toBuffer('image/jpeg',93))
    // Vertex stream: position, normal, square-root encoded RGB, alpha, UV.
    const data=Buffer.alloc(count*36+size*2)
    let offset=0
    for(let i=0;i<count;i++){
      for(const v of [position.getX(i),position.getY(i),-position.getZ(i),normal.getX(i),normal.getY(i),-normal.getZ(i)]) {
        assert(Number.isFinite(v))
        offset=data.writeFloatLE(v,offset)
      }
      for(const v of [color.getX(i),color.getY(i),color.getZ(i)]) {
        assert(Number.isFinite(v))
        data[offset++]=Math.round(255*Math.sqrt(Math.min(1,Math.max(0,v))))
      }
      data[offset++]=255
      offset=data.writeFloatLE(uv?.getX(i)??0,offset)
      offset=data.writeFloatLE(uv?.getY(i)??0,offset)
    }
    for(let i=0;i<size;i+=3) {
      for(const j of [i,i+2,i+1]) {
        const index=indices?.[j]??j
        assert(index<count)
        offset=data.writeUInt16LE(index,offset)
      }
    }
    assert.equal(offset,data.length)
    chunks.push(data)
    triangles+=size/3
  }
  writeFileSync(new URL(key+'.bytes',output),Buffer.concat(chunks))
  models++
}

for(const [id] of fleet.entries()) for(const [paint] of paints.entries())
  save('player-'+id+'-'+paint,makeModel('player',id,paint))
for(const kind of ['fighter','bomber','courier','director','formation','wingman','leader','raider','rotor','launcher','tank','fort','boat',
  'burner','siege','submarine','boss','wing','heavy-tank','heavy-fort','ship','carrier','train','disc','airship','mech'])
  save(kind,makeModel(kind))
save('depot',depot())
save('twinMG',makeModel('fort'))
console.log({models,triangles})
