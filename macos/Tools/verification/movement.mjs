// Run the native rules simulation separately, using only public Mac bridge snapshots.
// Replays supply inputs, not expected positions, kills or completion times.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createGame,flightDelta,step,attackTarget} from '../nativeRules/combat.mjs'
import {clearApproach} from '../nativeRules/tactics.mjs'
import {equipment,readHangar} from '../nativeRules/hangar.mjs'
import * as bridge from '../rules.mjs'

const {runs}=JSON.parse(readFileSync(new URL('replays.json',import.meta.url)))
const modes=['training','standard','veteran']
const width=Math.fround(800*16/9)
const seen=new Set(), totals={}
let frames=0,samples=0,wins=0
const depth=Math.cos(Math.PI/6)
const fixed=new Set(['depot','fort','vacantMG'])
const rotating=new Set(['tank','launcher'])
const kinds=['infantry','vacantMG','tank','launcher','boat','submarine','depot','fort']
bridge.shotBuffer()
// A successful pilot often destroys both variants before their special actions.
const probes=[6,8].map(id=>({id,mode:1,ticks:1200,probe:true}))
for(const {mode,id,ticks,controls,probe} of [...runs,...probes]){
  const difficulty=modes[mode]
  const key=difficulty+'/'+id
  if(!probe){
    assert(difficulty && id>=1 && id<=22 && !seen.has(key),key)
    seen.add(key)
  }
  // Seed only the preceding unlock so a stale replay cannot block later levels.
  const records=id===1?{}:{[id-1]:{score:1,seconds:60,stars:1}}
  bridge.load(JSON.stringify({mode,[difficulty]:records}))
  bridge.start(id,0,width)
  const game=createGame(width,id,equipment(readHangar()),difficulty)
  const tracks=new Map()
  for(let tick=0;tick<ticks && game.status==='playing';tick++){
    const k=Math.floor(tick/6)*3
    const x=probe?-600:controls[k]/10,y=probe?710:controls[k+1]/10
    const bomb=!probe && tick%6===0 && !!controls[k+2]
    assert(Number.isFinite(x+y),key+' missing controls')
    const lock=game.lock
    step(game,flightDelta(game,1/60),{x,y,bomb,axisX:0,axisY:0,mouse:true})
    const state=JSON.parse(bridge.tick(1/60,x,y,bomb,0,0,true))
    assert.equal(state.incoming,!state.boss&&clearApproach(game))
    if(!probe)frames++
    if(state.status!==game.status || state.distance!==game.distance || state.score!==game.score ||
      state.units.length!==game.enemies.length+game.falling.length+game.escorts.length)
      throw Error(key+' diverged at tick '+tick)
    for(const e of game.enemies){
      const u=state.units.find(a=>a.id===e.id)
      const label=e.role==='roofRocket'?'depot':e.variant||e.kind
      if(!u || u.kind!==e.kind || u.x!==e.x || u.y!==e.y || u.angle!==e.angle ||
        u.aimAngle!==(e.aimAngle??e.angle) || u.driveSpeed!==(e.driveSpeed||0) ||
        u.grounded!==(e.D!=null) || !Number.isFinite(u.x+u.y+u.angle+u.aimAngle+u.driveSpeed))
        throw Error(key+' bridge mismatch at tick '+tick+' '+label+'#'+e.id)
      if(!probe)samples++
      // Remove the shared scenery scroll before measuring autonomous motion.
      const z=(u.y-state.distance)/depth
      let t=tracks.get(e.id)
      if(!t){
        t={label,x:u.x,z,travel:0,speed:0,aim:0,deployed:false,dives:false,fired:false}
        tracks.set(e.id,t)
      }
      if(e.role==='column')assert.equal(u.model,e.slot?'raider':'leader')
      if(e.D==null)continue
      const model=['roofRocket','lamp','ambush','longGun'].includes(e.role)?e.role:e.bankSide && e.role==='twinMG'?'fieldMG':
        e.role==='cutter'?'cutter':e.role==='twinMG'?'twinMG':e.role==='flame'?'burner':e.role==='heavy'?'siege':label==='fort'&&e.armored?'director':label
      if(u.model!==model)throw Error(key+' wrong model '+label)
      if(e.role==='flame')assert.deepEqual(u.jet,e.jet||undefined)
      if(t.previousX!=null){
        const dx=(u.x-t.previousX)*60,dz=(z-t.previousZ)*60
        if(Math.abs(dx-u.driveSpeed*Math.sin(u.angle))>1e-5 ||
          Math.abs(dz-u.driveSpeed*Math.cos(u.angle))>1e-5)
          throw Error(key+' speed/heading mismatch at tick '+tick+' '+label+'#'+e.id)
      }
      t.previousX=u.x
      t.previousZ=z
      t.travel=Math.max(t.travel,Math.hypot(u.x-t.x,z-t.z))
      t.speed=Math.max(t.speed,u.driveSpeed)
      if(fixed.has(label) && (t.travel>1e-8 || t.speed!==0))
        throw Error(key+' moving emplacement '+label+'#'+e.id)
      if(rotating.has(label)){
        const target=lock?.source===e?lock:e.role==='heavy'?attackTarget(game,e):game.player
        const error=u.aimAngle-Math.atan2(target.x-u.x,target.y-u.y)
        if(Math.abs(Math.atan2(Math.sin(error),Math.cos(error)))>1e-7)
          throw Error(key+' turret off target at tick '+tick+' '+label+'#'+e.id)
        t.aim=Math.max(t.aim,Math.abs(Math.sin(u.aimAngle-u.angle)))
      }
      if(label==='launcher'){
        if(u.deploy!==e.deploy || !!u.fired!==!!e.fired || (u.deploy>0 && u.driveSpeed>1e-7))
          throw Error(key+' launcher rolling during deployment')
        if(u.deploy===1)t.deployed=true
        if(u.fired)t.fired=true
      }
      if(label==='submarine'){
        if(u.dive!==e.dive)throw Error(key+' dive mismatch')
        if(u.dive===1)t.dives=true
      }
    }
  }
  if(probe){
    assert([...tracks.values()].some(t=>id===6?t.deployed && t.fired:t.dives),key+' probe failed')
    console.log('PASS',key,id===6?'deployed & launched':'fully submerged')
    continue
  }
  if(game.status==='won')wins++
  const counts={}
  for(const t of tracks.values()){
    const a=totals[t.label]??={count:0,moving:0,travel:0,speed:0,aimed:0,deployed:0,dives:0}
    counts[t.label]=(counts[t.label]||0)+1
    a.count++
    if(t.travel>1 && t.speed>0)a.moving++
    a.travel=Math.max(a.travel,t.travel)
    a.speed=Math.max(a.speed,t.speed)
    if(t.aim>.1)a.aimed++
    if(t.deployed)a.deployed++
    if(t.dives)a.dives++
  }
  console.log(key,game.status,kinds.map(name=>name+'='+(counts[name]||0)).join(' '))
}
console.table(totals)
assert.equal(seen.size,66)
for(const kind of kinds){
  const t=totals[kind]
  assert(t?.count>0,'Missing '+kind)
  if(fixed.has(kind))continue
  assert(t.moving>0 && t.travel>10,kind+' lacks autonomous movement')
  if(rotating.has(kind))assert(t.aimed>0,kind+' turret locked to hull')
}
assert.equal(wins,runs.length,'Shared input replay no longer clears all sorties')
console.log('PASS',seen.size,'movement replays, wins',wins,'frames',frames,'enemy samples',samples)
