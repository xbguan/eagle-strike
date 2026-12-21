// Optional comparison against the frozen browser build's source. Never imported by the game.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import * as native from '../nativeRules/combat.mjs'
import * as original from '../../../html/combat.mjs'

function survey(engine,id,level) {
  const g=engine.createGame(Math.fround(800*16/9),id,undefined,level)
  // Keep the full deployment visible, independent of targeting and pilot skill.
  g.player.cooldown=g.player.invuln=300
  const seen=new Set(),counts={},dive=[],roles=[]
  for(let tick=1;tick<11000 && !g.bossSpawned;tick++){
    engine.step(g,1/60,{mouse:true,x:-600,y:710})
    for(const u of g.enemies){
      if(u.variant==='submarine')dive.push([tick,u.x,u.y,u.dive])
      if(seen.has(u.id))continue
      seen.add(u.id)
      if(['interceptor','cutter','flanker'].includes(u.role))roles.push(u.role)
      const key=u.bossType?'boss-'+u.bossType:engine.unitModel(u)
      counts[key]=(counts[key]||0)+1
    }
  }
  assert(g.bossSpawned)
  return {counts,dive,roles}
}
const types=new Set()
for(const level of ['training','standard','veteran']){
  for(let id=1;id<=22;id++){
    const a=survey(original,id,level),b=survey(native,id,level)
    const baseline={...b.counts}
    for(const role of b.roles){
      if(role==='cutter')continue
      assert(baseline.raider>0)
      if(!--baseline.raider)delete baseline.raider
      baseline.fighter=(baseline.fighter||0)+1
    }
    if(baseline.twinMG){
      assert.notEqual(level,'training')
      assert.equal(baseline.twinMG,1)
      baseline.fort=(baseline.fort||0)+baseline.twinMG
      delete baseline.twinMG
    }
    assert.deepEqual(baseline,a.counts,level+' '+id)
    assert.deepEqual(b.dive,a.dive,level+' '+id+' submarine')
    for(const model of Object.keys(b.counts)){
      types.add(model)
      if(!model.startsWith('boss-'))assert(existsSync(new URL('../../Assets/Fleet/Resources/Airframes/'+model+'.bytes',import.meta.url)),model)
    }
    if(id===8)assert.equal(b.counts.submarine||0,level==='training'?0:1)
    if(b.dive.length)assert(b.dive.some(row=>row[3]===1))
    console.log(level,id,JSON.stringify(b.counts),b.dive.length,b.roles.join(','))
  }
}
console.log('MATCH',types.size,[...types].sort().join(','))
