import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {elite,fly} from './pilot.mjs'
import {createGame,enableAssault,inBlastZone,step} from '../nativeRules/combat.mjs'
import {missions,ratings} from '../nativeRules/campaign.mjs'
import {equipment,readHangar} from '../nativeRules/hangar.mjs'

const directory=process.env.REEF_CHECK_DIR
assert.ok(directory,'Set REEF_CHECK_DIR to the isolated native verification directory')
const pilots={fly,elite}
const routes={training:'training',standard:'standard',veteran:'veteran',ace:'ace',
  standardAssault:'standard',veteranAssault:'veteran'}
const width=Math.fround(800*16/9)
const cadences=[6,12,18]

// These state-aware pilots measure relative pressure, not human success rates.
// One attempt per cell. A second run uses only the recorded pointer and bomb
// inputs, so any accidental advantage from writing game state fails the audit.
function sortie(id,route,cadence,controls,pilot) {
  const mode=routes[route]
  const aircraft=equipment(readHangar())
  const g=createGame(width,id,aircraft,mode)
  if(route!==mode || mode==='ace') enableAssault(g)
  assert.ok(!g.practice && !g.survival && !g.mission.side && !g.support && !aircraft.support)
  assert.equal(aircraft.code,'F-01')
  assert.deepEqual([aircraft.gun,aircraft.speed,g.player.hp,g.player.bombs,g.player.invuln],[10,100,6,3,0])
  let ticks=0,bossTime=0,arrival=0,bossDamage=0,bossHits=0,bossSalvos=0
  while(g.status==='playing' && ticks<14400) {
    const update=ticks%cadence===0
    if(pilot && update) {
      const bombLocks=g.player.bombs && !g.bombs.length ?
        g.enemies.filter(e=>(e.D!=null || e.kind==='boss') && inBlastZone(g,e)).map(e=>e.id):[]
      const goal=pilot({...g,bombLocks})
      controls.push(Math.round(goal.x*10),Math.round(goal.y*10),Number(!!goal.bomb))
    }
    const k=Math.floor(ticks/cadence)*3
    step(g,1/60,{mouse:true,x:controls[k]/10,y:controls[k+1]/10,bomb:update && !!controls[k+2]})
    ticks++
    if(!g.bossSpawned) continue
    if(!bossTime) {
      bossTime=ticks
      arrival=g.player.hp
    }
    // Damage includes any surviving escorts or rounds. Salvos count only
    // the boss's own muzzle events, not individual bullets or launched planes.
    for(const e of g.events) {
      if(e.type==='hurt') bossDamage++
      if(e.type==='hit' && e.kind==='boss') bossHits++
      if(e.type==='salvo' && e.kind==='boss') bossSalvos++
    }
  }
  assert.ok(!g.rescued && g.status!=='playing')
  assert.equal(controls.length,3*Math.ceil(ticks/cadence))
  return {id,route,cadence,ticks,won:Number(g.status==='won'),hits:g.hits,reach:Number(!!bossTime),
    bossTime,arrival,preHits:g.hits-bossDamage,bossDamage,bossHits,bossSalvos,score:g.score,stars:ratings(g)}
}

function totals(rows) {
  return Object.fromEntries(['won','reach','hits','preHits','bossDamage','bossHits','bossSalvos','stars']
    .map(k=>[k,rows.reduce((n,r)=>n+r[k],0)]))
}

mkdirSync(directory,{recursive:true})
for(const name of process.argv.length>2 ? process.argv.slice(2) : Object.keys(pilots)) {
  assert.ok(Object.hasOwn(pilots,name),'Expected fly or elite')
  const runs=[],summary={}
  for(const route of Object.keys(routes)) {
    for(const {id} of missions) {
      for(const cadence of cadences) {
        const controls=[]
        const result=sortie(id,route,cadence,controls,pilots[name])
        assert.ok(controls.every(Number.isSafeInteger))
        assert.deepEqual(sortie(id,route,cadence,controls),result,name+' '+route+' '+id+' '+cadence)
        runs.push(result)
      }
    }
    summary[route]=totals(runs.filter(r=>r.route===route))
  }
  const reversals={}
  for(const [a,b] of [['standard','veteran'],['veteran','ace'],['standard','standardAssault'],
    ['veteran','veteranAssault'],['veteranAssault','ace']]) {
    const wins=(route,id)=>runs.filter(r=>r.route===route && r.id===id && r.won).length
    reversals[a+' vs '+b]=missions.map(m=>m.id).filter(id=>wins(b,id)>wins(a,id))
  }
  console.log(name,'verified',runs.length,'sorties, 100/200/300 ms control intervals')
  console.table(summary)
  console.log('More wins on second route by mission',reversals)
  writeFileSync(join(directory,'difficulty-'+name+'.json'),JSON.stringify({pilot:name,summary,reversals,runs}))
}
