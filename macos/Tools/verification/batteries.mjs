// node Tools/verification/batteries.mjs <Edge capture directory> <Unity check directory>
import {readFileSync,writeFileSync,copyFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {missions} from '../../../html/campaign.mjs'
const [edge,mac]=process.argv.slice(2)
const root=fileURLToPath(new URL('../../Verification',import.meta.url))
const read=file=>readFileSync(file,'utf8')
const goals=JSON.parse(read(join(edge,'targets.json')))
const html=JSON.parse(read(join(edge,'boss.json')))
const log=read(join(mac,'native.log'))
assert(log.includes('NATIVE_SIGHTS_OK frames='+goals.length+' '))
const samples=new Map([...log.matchAll(/^NATIVE_SIGHT (\w+) (\d+) marks=(\d+) hp=(\d+) port=(\d+) starboard=(\d+)/gm)].map(([,name,...vals])=>[name,vals.map(Number)]))
assert.equal(samples.size,html.filter(e=>!e.model&&!e.field).length)
const views=[]
for(const g of goals){
  const e=html.find(f=>f.name===g.name)
  if(g.field){
    assert.deepEqual(e,g)
    assert(log.includes('NATIVE_ROUTE '+g.name+' '+g.tick+' shots='+g.shots+' marks='+g.marks+' score='+g.score+' hp='+g.hp))
    continue
  }
  if(g.model){
    assert.deepEqual(e,g)
    assert(log.includes('NATIVE_UNIT '+g.name+' '+g.tick+' '+g.model))
    continue
  }
  for(const k of ['id','hp','tick','port','starboard'])assert.equal(e[k],g[k])
  for(const k of ['angle','flash','span','x','y','playerX','playerY'])assert(Math.abs(e[k]-g[k])<.001,k+' '+g.name)
  const [tick,marks,body,l,r]=samples.get(g.name)
  assert.deepEqual([tick,body,l,r],[g.tick,g.hp,g.port,g.starboard])
  const visible=+(l>0)+ +(r>0)
  const raised=['plane','wing','disc','mech','airship'].includes(missions[g.id-1].bossType)
  const onScreen=[l,r].filter((hp,index)=>{
    const offset=index===0?-g.span:g.span
    const barY=g.y+(raised?6-g.angle*offset:-19)-21
    return hp>0&&barY>=0&&barY<800&&Math.abs(g.x+offset)<800*8/9
  }).length
  assert.equal(marks,onScreen,'Visible battery count '+g.name)
  views.push({...g,marks,visible})
}
for(const m of missions){
  const rows=views.filter(i=>i.id===m.id)
  assert(rows.some(i=>i.broken===0&&i.visible<2),'No weapon destroyed '+m.id)
  for(let n=-1;n<=5;n++)assert(rows.some(i=>i.delta===n),'Missing consecutive hit '+m.id)
}
for(const src of ['edge','mac'])mkdirSync(join(root,'boss',src),{recursive:true})
for(const g of goals){
  const jpg=g.name+'.jpg'
  copyFileSync(join(edge,jpg),join(root,'boss/edge',jpg))
  copyFileSync(join(mac,'boss',jpg),join(root,'boss/mac',jpg))
}
writeFileSync(join(root,'boss/targets.json'),JSON.stringify(goals))
writeFileSync(join(root,'boss/edge.json'),JSON.stringify(html))
const titles=missions.map(m=>m.code+'　'+m.title+' · '+m.boss)
const page=read(new URL('./batteries.html',import.meta.url)).replace('@@data@@',JSON.stringify({views,titles}))
writeFileSync(join(root,'炮台逐帧.html'),page)
console.log('PASS',missions.length,'sorties',views.length,'matched frames',views.filter(i=>i.marks!==i.visible).length,'entry frames with clipped bars')
