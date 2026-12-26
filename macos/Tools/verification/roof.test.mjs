import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,enableAssault,specialUnits,step,unitModel} from '../nativeRules/combat.mjs'
import {tacticLabel} from '../nativeRules/tactics.mjs'
import {warnings} from '../warnings.mjs'

const dt=1/60
const modes=['training','standard','veteran','ace']
const sites=[12,15,17,18,20,21,22]
const buildings=['roofRocket','twinMG','flame']

// Deploy the actual target in isolation without rewriting mission tables.
function site(role,mode='ace',id=17,assault=true) {
  const g=createGame(1422,id,undefined,mode)
  if(assault) enableAssault(g)
  const D=role==='twinMG' ? 1865 : specialUnits[id][role==='flame' ? 'flame' : 'launcher']
  g.nextTarget=g.mission.targets.findIndex(t=>t[0]===D)
  assert.ok(g.nextTarget>=0)
  g.nextEncounter=g.mission.encounters.length
  g.nextWave=g.waves.length
  g.nextDrop=g.player.cooldown=Infinity
  g.time=(D-480)/95
  step(g,dt)
  g.nextTarget=g.mission.targets.length
  const e=g.enemies.find(e=>e.D===D)
  assert.ok(e)
  g.player.x=e.x+80
  return {g,e}
}

test('roof launchers stay on their lots, leaving field trucks and ordinary missions mobile',()=>{
  for(const id of [...sites,6,14]) for(const assault of [true,false]) {
    const {g,e}=site('roofRocket','standard',id,assault)
    const rooftop=assault && sites.includes(id)
    assert.equal(unitModel(e),rooftop ? 'roofRocket' : 'launcher')
    assert.equal(e.variant,'launcher')
    const x=e.x
    step(g,1)
    assert.equal(e.x===x,rooftop)
    if(rooftop) {
      assert.equal(e.angle,0)
      assert.ok(Math.abs(e.y-(400+g.distance-e.D))<1e-6)
    }
  }
})

test('each rooftop missile has an independent warning and a dodgeable fixed aim',()=>{
  const times=[]
  for(const mode of modes) {
    const {g,e}=site('roofRocket',mode)
    let locks=0,fired=0,target
    for(let t=0;t<360;t++) {
      step(g,dt,{x:target ? target.x-280 : e.x+80,y:700,mouse:true})
      if(g.lock && g.lock!==target) {
        target=g.lock
        locks++
        if(locks===1) times.push(target.delay)
        assert.ok(target.delay>=.7)
        assert.match(tacticLabel(g),/屋顶火箭/)
        assert.ok(warnings(g).some(w=>w.kind==='ray' && w.x===e.x && w.y===e.y))
      }
      for(const cue of g.events) if(cue.type==='salvo' && cue.source===e.id) {
        assert.equal(++fired,locks)
        assert.equal(cue.pattern,'missile')
        assert.ok(Math.abs(cue.heading-Math.atan2(target.x-e.x,target.y-e.y))<1e-6)
        assert.equal(cue.x,e.x)
        assert.equal(cue.y,e.y)
      }
    }
    assert.equal(g.hits,0)
    assert.equal(fired,g.elite ? 2 : 1)
  }
  assert.ok(times.every((delay,i)=>!i || delay<times[i-1]))
})

test('harder streets lengthen fixed bursts and extend the warned flame lane without extra armour',()=>{
  let prior=0,priorReach=0
  for(const mode of modes) {
    const {g,e}=site('twinMG',mode)
    const aim=g.player.x,shots=[]
    for(let t=0;t<220;t++) {
      step(g,dt,{mouse:true,x:shots.length ? aim-300 : aim})
      for(const cue of g.events) if(cue.type==='salvo' && cue.source===e.id) {
        assert.ok(Math.abs(cue.heading-Math.atan2(aim-cue.x,650-cue.y))<1e-6)
        shots.push(cue)
      }
      if(shots.length && !e.burst) break
    }
    assert.ok(shots.length>prior)
    prior=shots.length
    const flame=site('flame',mode)
    for(let t=0;t<220 && !flame.e.jet;t++) step(flame.g,dt)
    const jet=flame.e.jet
    assert.ok(!jet.active && jet.delay>=.7 && jet.reach>priorReach)
    priorReach=jet.reach
    assert.equal(flame.e.maxHp,26)
    for(let t=0;t<190;t++) step(flame.g,dt,{mouse:true,x:flame.e.x-350})
    assert.equal(flame.g.hits,0)
  }
})

for(const role of buildings) test(role+' roof breach permanently cancels active weapons and gives no duplicate kill',()=>{
  for(const direct of [true,false]) {
    const {g,e}=site(role)
    const armed=()=>g.lock?.source===e || !!e.burst || !!e.jet?.active
    for(let t=0;t<350 && !armed();t++) step(g,dt)
    assert.ok(armed(),role)
    if(g.lock) g.lock.start=g.time-g.lock.delay
    if(e.burst) e.burst.next=g.time
    const bomb=()=>g.bombs.push({x:e.x,y:e.y,life:dt,vy:0})
    if(direct) bomb()
    else for(let i=0;i<Math.ceil(e.maxHp/2);i++) {
      g.shots.push({id:g.nextId++,x:e.x,y:e.y,vx:0,vy:-100,enemy:false})
    }
    step(g,dt)
    assert.equal(e.roofBroken,true)
    assert.equal(armed(),false)
    assert.equal(g.lock,null)
    assert.deepEqual(g.events.filter(v=>v.type==='roof').map(v=>v.source),[e.id])
    assert.ok(!g.events.some(v=>v.type==='salvo' || v.type==='jet'))
    if(!direct) {
      assert.ok(e.hp>0 && g.enemies.includes(e))
      assert.equal(g.kills,0)
      const y=e.y
      for(let i=0;i<90;i++) {
        step(g,dt)
        assert.ok(!armed() && !g.events.some(v=>['salvo','sight','jet','roof'].includes(v.type)))
      }
      assert.ok(e.y>y)
      bomb()
      step(g,dt)
      assert.ok(!g.events.some(v=>v.type==='roof'))
    }
    assert.equal(g.kills,1)
    assert.deepEqual(g.events.filter(v=>v.type==='explode').map(v=>v.wreck),['gunhouse'])
  }
})
