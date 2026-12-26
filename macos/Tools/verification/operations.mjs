import assert from 'node:assert/strict'
import {mkdirSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {elite,fly} from './pilot.mjs'
import {createGame,enableAssault,inBlastZone,step} from '../nativeRules/combat.mjs'
import {elapsedSeconds,missions,ratings} from '../nativeRules/campaign.mjs'
import {equipment,readHangar} from '../nativeRules/hangar.mjs'
import * as bridge from '../rules.mjs'

const directory=process.env.REEF_CHECK_DIR
assert.ok(directory,'Set REEF_CHECK_DIR to the isolated native verification directory')
const width=Math.fround(800*16/9)
const route=4,dt=1/60
const runs=[]

// Use the same integer tenths and six-tick input cadence as FlightCheck.
// Generate candidate inputs without touching the production bridge's save.
function record(id,key,pilot) {
  const game=createGame(width,id,equipment(readHangar()),key)
  enableAssault(game)
  const controls=[]
  let ticks=0
  while(game.status==='playing' && ticks<14400) {
    if(ticks%6===0) {
      const bombLocks=game.player.bombs && !game.bombs.length ?
        game.enemies.filter(e=>(e.D!=null || e.kind==='boss') && inBlastZone(game,e)).map(e=>e.id):[]
      const goal=pilot({...game,bombLocks})
      controls.push(Math.round(goal.x*10),Math.round(goal.y*10),Number(!!goal.bomb))
    }
    const k=controls.length-3
    step(game,dt,{mouse:true,x:controls[k]/10,y:controls[k+1]/10,bomb:ticks%6===0 && !!controls[k+2]})
    ticks++
  }
  if(game.status!=='won') return null
  assert.ok(controls.every(Number.isSafeInteger))
  return {id,route,ticks,score:game.score,kills:game.kills,stars:ratings(game),controls}
}

// Re-run each winning recording via the actual application entry points.
// Only this second pass advances the isolated campaign and grants rewards.
function verify(row,key) {
  const {id,ticks,controls}=row
  const before=JSON.parse(bridge.save())
  assert.equal(Object.keys(before[key]).length,id-1)
  assert.equal(before.hangar.active,0)
  assert.equal(before.hangar.mounted[0],'')
  assert.deepEqual(before.hangar.levels[0],[0,0,0,0])
  const launch=JSON.parse(bridge.start(id,route,width))
  assert.ok(launch.assault && !launch.practice)
  let frame
  for(let i=0;i<ticks;i++) {
    const k=Math.floor(i/6)*3
    frame=bridge.tick(dt,controls[k]/10,controls[k+1]/10,i%6===0 && !!controls[k+2],0,0,true)
  }
  const result=JSON.parse(frame)
  assert.equal(result.status,'won',key+' '+id)
  for(const prop of ['score','kills','stars']) assert.equal(result[prop],row[prop],key+' '+id+' '+prop)
  assert.ok(Math.abs(result.time-ticks*dt)<1e-6)
  const saved=bridge.save()
  const after=JSON.parse(saved)
  const record=after[key][id]
  assert.equal(record.score,row.score)
  assert.equal(record.stars,row.stars)
  assert.equal(record.seconds,elapsedSeconds(result.time))
  assert.equal(record.honours.chain,result.bestChain)
  assert.equal(record.honours.valor,result.valor)
  assert.ok(record.honours.medals & 32)
  assert.ok(result.reward>0)
  assert.equal(after.hangar.parts-before.hangar.parts,result.reward)
  const next=id===missions.length ? 1 : id+1
  assert.equal(after.checkpoints[key],next)
  const menu=JSON.parse(bridge.load(saved))
  assert.equal(menu.index,row.mode)
  assert.equal(menu.next,next)
  assert.equal(menu.jobs[next-1].access,'open')
  assert.equal(bridge.save(),saved)
}

bridge.shotBuffer()
for(const [mode,key] of [[1,'standard'],[3,'ace']]) {
  bridge.load('{}')
  bridge.change(1,mode)
  for(const {id} of missions) {
    const candidate=record(id,key,elite) || record(id,key,fly)
    assert.ok(candidate,key+' '+id+' no winning recording')
    const row={mode,...candidate}
    verify(row,key)
    runs.push(row)
    console.log('PASS',key,id,row.ticks,row.score,row.kills,row.stars)
  }
}
assert.equal(runs.length,44)
mkdirSync(directory,{recursive:true})
const file=join(directory,'assault.json')
const temporary=file+'.'+process.pid+'.tmp'
writeFileSync(temporary,JSON.stringify({runs}),{flag:'wx'})
renameSync(temporary,file)
console.log('Verified',runs.length,'assault sorties',runs.reduce((n,r)=>n+r.ticks,0),'ticks',file)
