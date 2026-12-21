// Select consecutive real frames around a battery hit, then the first break and charge.
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {unitModel} from '../nativeRules/combat.mjs'
import {missions} from '../nativeRules/campaign.mjs'
const dir=process.argv[2]
const url=new URL('../rules.mjs',import.meta.url)
const src=readFileSync(url,'utf8').replace(/from '([^']+)'/g,(_,u)=>"from '"+new URL(u,url).href+"'")
const rules=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport const game=()=>g').toString('base64'))
const {runs}=JSON.parse(readFileSync(new URL('replays.json',import.meta.url)))
rules.load('{}')
rules.change(1,1)
const targets=[]
const examples=new Set()
for(const {id,mode,controls,ticks} of runs){
  if(mode!==1)continue
  rules.start(id,0,Math.fround(800*16/9))
  const history=new Map()
  const middle=missions[id-1].duration*30
  let peak
  let strike,broken,aligned,charge,clean,hit
  for(let i=0;i<ticks;i++){
    const tick=i+1,k=Math.floor(i/6)*3
    rules.tick(1/60,controls[k]/10,controls[k+1]/10,i%6===0&&!!controls[k+2],0,0,1)
    const g=rules.game(),b=g.enemies.find(e=>e.mounts)
    if(!g.bossSpawned && g.status==='playing' && (tick===middle || (tick>middle+90 && (!peak || g.shots.length>peak.shots)))){
      const field={id,tick,field:true,score:g.score,hp:g.player.hp,shots:g.shots.length,
        marks:g.mission.encounters.length,playerX:g.player.x,playerY:g.player.y}
      if(tick===middle)targets.push({...field,name:'mid_'+id})
      else peak={...field,name:'peak_'+id}
    }
    if(!b)for(const e of g.enemies){
      const key=e.jet?.active&&e.jet.reach>315?'plume':
        e.jet&&!e.jet.active&&e.jet.heat>.58?'lane':
        e.role==='heavy'&&e.volley?'siege':
        e.role==='column'&&!e.slot&&e.y>145&&g.enemies.filter(a=>a.role==='column').length===3?'column':''
      if(!key||examples.has(key))continue
      examples.add(key)
      targets.push({id,tick,name:key+'_'+id,model:unitModel(e),unitId:e.id,hp:e.hp,x:e.x,y:e.y,
        reach:e.jet?.reach||0,width:e.jet?.width||0,active:!!e.jet?.active,angle:e.aimAngle??e.angle})
      break
    }
    if(!b)continue
    const [l,r]=b.mounts
    const a={id,tick,hp:b.hp,port:l.hp,starboard:r.hp,x:b.x,y:b.y,flash:b.flash,angle:b.angle,span:r.offset,playerX:g.player.x,playerY:g.player.y}
    history.set(tick,a)
    const prev=history.get(tick-1)
    if(!prev||b.y<39)continue
    if(!strike&&(a.port<prev.port||a.starboard<prev.starboard))strike=tick
    if(!hit&&a.hp<prev.hp)hit=tick
    if(!broken&&g.events.some(e=>e.kind==='mount'&&e.type==='chain'))broken=tick
    if(!aligned&&b.mounts.some(m=>m.hp>0&&Math.abs(Math.abs(g.player.x-b.x-m.offset)-17)<37)&&g.player.y>b.y+40)aligned=tick
    if(!charge&&b.cooldown<.16*g.bossCadence)charge=tick
    if(!clean&&b.y>108&&b.flash===0)clean=tick
  }
  const selected=new Map()
  assert(peak && peak.tick<missions[id-1].duration*60,'Expected a pre-boss firefight '+id)
  targets.push(peak)
  function pick(t,label){
    if(history.has(t)&&!selected.has(t))selected.set(t,label)
  }
  const pivot=strike||hit
  assert(pivot,'Boss never hit '+id)
  for(let d=-1;d<=5;d++)pick(pivot+d,'hit'+(d+1))
  if(broken)for(const d of [-1,0,1,12,18])pick(broken+d,'break'+(d+1))
  pick(charge,'power')
  pick(aligned,'aim')
  pick(clean,'clean')
  console.log(id,'hit',pivot,'battery',strike,'disabled',broken,'aim',aligned,'charge',charge,'frames',selected.size)
  for(const [tick,key] of [...selected].sort(([a],[b])=>a-b)){
    targets.push({...history.get(tick),name:key+'_'+id,delta:tick-pivot,broken:broken?tick-broken:null})
  }
}
assert.equal(examples.size,4,'Missing reinforcement examples')
targets.sort((a,b)=>a.id-b.id || a.tick-b.tick)
assert.equal(targets.filter(t=>t.field).length,44)
writeFileSync(join(dir,'targets.json'),JSON.stringify(targets))
