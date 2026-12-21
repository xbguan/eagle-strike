// Bake camera-facing canopy and shelf maps from the same source as the route.
import {createRequire} from 'node:module'
import {writeFileSync} from 'node:fs'
import {missions} from '../../../html/campaign.mjs'
import {Scene} from '../../../html/node_modules/three/build/three.module.js'
const require=createRequire(import.meta.url)
const {createCanvas}=require('@napi-rs/canvas')
const out=name=>new URL('../../Assets/World/Resources/FlightWorld/'+name+'.png',import.meta.url)
const noop=new Proxy({}, {get:()=>()=>noop})
global.document={createElement:()=>({getContext:()=>noop})}
const {createTerrain}=await import('../../../html/terrain.mjs')
const scene=new Scene(), terrain=createTerrain(scene)
function bake(name,w,h,get){
  const c=createCanvas(w,h)
  const ctx=c.getContext('2d')
  const pixels=ctx.createImageData(w,h)
  for(let i=0;i<w*h;i++){
    const [r,g,b]=get(i)
    const a=4*(i%w+(h-1-Math.floor(i/w))*w)
    pixels.data[a]=r
    pixels.data[a+1]=g
    pixels.data[a+2]=b
    pixels.data[a+3]=255
  }
  ctx.putImageData(pixels,0,0)
  writeFileSync(out(name),c.toBuffer('image/png'))
}
for (const m of missions.filter(m=>m.naval||[1,4].includes(m.id))){
  terrain.select(m)
  if(m.id===1){
    const w=terrain.cloudField.image.data
    bake('sea',512,512,i=>[w[4*i],w[4*i+1],w[4*i+2]])
    const mask=scene.children.find(o=>o.userData.canopy).children[0].material.map.image.data
    bake('leaves',256,256,i=>[mask[4*i+3],mask[4*i+1],mask[4*i]])
  }
  const img=scene.children[0].material.uniforms.coast.value.image.data
  bake('shelf'+m.id,512,m.id===1 ? 512 : 2048,i=>[img[2*i],0,0])
}
