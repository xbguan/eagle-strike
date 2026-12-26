import test from 'node:test'
import assert from 'node:assert/strict'
import {missions} from '../nativeRules/campaign.mjs'
import {createGame,enableAssault,step,unitModel,inBlastZone,bombDelay,bombRadius} from '../nativeRules/combat.mjs'
import {deployConvoy} from '../nativeRules/convoy.mjs'
import {load,start,tick} from '../rules.mjs'

const routes=[[6,1981,2324,2379,1,550],[15,3203,3640,3965,-1,950]]
const dt=1/60

function crossing([id,first,D],mode='ace') {
  const g=createGame(1422,id,undefined,mode)
  enableAssault(g)
  g.time=(D-480)/95
  g.nextTarget=g.mission.targets.findIndex(([d])=>d===first)
  g.nextEncounter=g.mission.encounters.length
  g.nextWave=g.waves.length
  g.player.invuln=g.player.cooldown=g.nextDrop=200
  step(g,dt)
  const cars=g.enemies.filter(e=>e.convoy)
  assert.equal(cars.length,3)
  return {g,cars}
}

test('convoy only trades three unshielded sites on each assault railroad',()=>{
  for(const m of missions) {
    const rail=routes.find(([id])=>id===m.id)
    const replaced=[]
    for(const [base,,,armored] of m.targets) {
      const g=createGame(1422,m.id)
      assert.equal(deployConvoy(g,base,assert.fail),false)
      enableAssault(g)
      g.practice=true
      assert.equal(deployConvoy(g,base,assert.fail),false)
      g.practice=false
      if(!deployConvoy(g,base,()=>{})) continue
      assert.ok(!armored)
      replaced.push(base)
    }
    assert.deepEqual(replaced,rail ? rail.slice(1,4) : [])
  }
})

test('the engine leads on the fixed rail and both gun cars fire from rotating barrels',()=>{
  for(const route of routes) for(const mode of ['training','standard','veteran','ace']) {
    const [id,,D,,direction]=route
    const {g,cars}=crossing(route,mode)
    const fired=new Set()
    assert.deepEqual(cars.map(unitModel),['railEngine','railGun','railGun'])
    for(let frame=0;frame<620;frame++) {
      for(let i=0;i<cars.length;i++) {
        const e=cars[i]
        if(e.y>=895) continue
        assert.ok(Math.abs(e.y-(400+g.distance-D))<1e-7)
        assert.ok(Math.abs(e.x)<=489)
        if(i) assert.ok(Math.abs(cars[0].x-e.x-i*82*direction)<1e-6)
      }
      step(g,dt)
      for(const cue of g.events) {
        if(cue.type!=='salvo') continue
        const car=cars.find(e=>e.id===cue.source)
        if(!car) continue
        assert.equal(car.kind,'fort')
        assert.equal(cue.weapon,'flak')
        assert.ok(Number.isFinite(car.aimAngle) && car.driveSpeed>0)
        assert.ok(Math.hypot(car.x-cue.x,car.y-cue.y)>24)
        fired.add(car.id)
      }
    }
    assert.equal(fired.size,2,id+' '+mode)
    assert.ok(!g.enemies.some(e=>e.convoy))
  }
})

test('direct hits detach only trailing cars, brake smoothly and never respawn a gun',()=>{
  for(const route of routes) for(const index of [0,1,2]) {
    const {g,cars}=crossing(route)
    step(g,2)
    const target=cars[index]
    const hp=target.hp
    for(let i=0;i<hp;i++)
      g.shots.push({id:g.nextId++,x:target.x,y:target.y,vx:0,vy:-50,enemy:false})
    step(g,dt)
    assert.equal(target.hp,0)
    assert.equal(g.kills,1)
    assert.equal(g.events.filter(e=>e.type==='explode' && e.ground).length,1)
    const remaining=cars.filter(e=>e!==target)
    for(const e of remaining)assert.equal(e.hp,e.maxHp)
    step(g,.3)
    for(const e of remaining)if(e.car>index)assert.ok(e.driveSpeed>20 && e.driveSpeed<65)
    step(g,1)
    for(const e of remaining)assert.equal(e.driveSpeed>0,e.car<index)
    assert.equal(g.enemies.filter(e=>e.convoy).length,2)
    assert.equal(g.disabled,0)
    assert.equal(g.breaches,0)
    assert.ok(!g.bossSpawned)
  }
})

test('bomb prediction includes lateral travel and one blast credits the original site budget',()=>{
  for(const route of routes) {
    const [id,,,,direction,budget]=route
    const {g,cars}=crossing(route)
    step(g,3)
    const engine=cars[0]
    g.player.y=300+engine.y+95*bombDelay
    g.player.x=engine.x+direction*(bombRadius+47)
    assert.equal(inBlastZone(g,engine),true)
    g.player.x=engine.x-direction*(bombRadius+17)
    assert.equal(inBlastZone(g,engine),false)
    const x=cars[1].x+direction*cars[1].driveSpeed*bombDelay
    g.bombs.push({id:g.nextId++,x,y:g.player.y-300,vy:0,life:bombDelay})
    step(g,.5)
    assert.equal(g.kills,3)
    assert.equal(g.score,budget)
    assert.equal(g.precision,1)
    assert.equal(g.breaches,0)
    assert.equal(g.progress,id===15?3:0)
    assert.ok(!g.enemies.some(e=>e.convoy))
  }
})

// Match the eastbound approach phase of the native station probe. Keep
// this pilot lower for the full 30/55 Hz crossing, beyond the photo stop.
const approachX=(id,time)=>id===15?530*Math.sin(time+2.2):600*Math.cos(time*1.1)

test('the native bridge exposes each rail segment without changing ordinary or drill entries',()=>{
  const history=Object.fromEntries(missions.map(m=>[m.id,{score:100,stars:2,seconds:90}]))
  load(JSON.stringify({mode:1,standard:history}))
  for(const [id,,D] of routes) for(const entry of [0,4,5]) {
    let f=JSON.parse(start(id,entry,1422))
    for(let n=0;n<Math.ceil((D-450)/95*10) && f.status==='playing';n++) {
      f=JSON.parse(tick(.1,approachX(id,f.time),720,0,0,0,true))
      if(entry===5) break
    }
    assert.equal(f.status,'playing')
    const cars=f.units.filter(e=>e.model==='railEngine'||e.model==='railGun')
    assert.equal(cars.length,entry===4 ? 3 : 0)
    for(const e of cars)assert.ok(e.grounded && e.driveSpeed>0 && e.hp===e.maxHp)
    if(entry===5)assert.ok(f.boss && f.practice)
  }
})

test('multi-step frames attach the flash to the rendered barrel without redirecting the salvo',()=>{
  const standard=Object.fromEntries(missions.map(m=>[m.id,{score:100,stars:2,seconds:90}]))
  load(JSON.stringify({mode:1,standard}))
  for(const [id,,D] of routes) for(const hz of [30,55]) {
    const g=createGame(1422,id)
    enableAssault(g)
    let f=JSON.parse(start(id,4,1422))
    let flashes=0
    while(f.status==='playing' && f.distance<D+400) {
      const x=approachX(id,f.time)
      f=JSON.parse(tick(f.distance<D-480 ? .1 : 1/hz,x,720,0,0,0,true))
      step(g,f.advance,{x,y:720,mouse:true})
      assert.equal(f.player.hp,g.player.hp)
      assert.equal(f.events.length,g.events.length)
      for(const cue of f.events) {
        if(cue.type!=='salvo') continue
        const u=f.units.find(e=>e.id===cue.source && e.model==='railGun')
        if(!u) continue
        const raw=g.events.find(e=>e.type==='salvo' && e.source===cue.source)
        assert.equal(cue.heading,raw.heading)
        assert.deepEqual(f.shots.map(s=>[s.x,s.y,s.vx,s.vy]),g.shots.map(s=>[s.x,s.y,s.vx,s.vy]))
        const s=Math.sin(u.aimAngle),c=Math.cos(u.aimAngle)
        const dx=cue.x-u.x,dz=(cue.y-u.y+14.15)/Math.sqrt(.75)+4
        assert.ok(Math.abs(dx*s+dz*c-57.75)<1e-6,'off muzzle on route '+id)
        const side=g.enemies.find(e=>e.id===u.id).firedSide
        assert.equal(Math.abs(side),5.5)
        assert.ok(Math.abs(dx*c-dz*s-side)<1e-6)
        flashes++
      }
    }
    assert.ok(f.distance>=D+400,'incomplete crossing on route '+id+' at '+hz+' Hz')
    assert.ok(flashes>0,'no rail salvo on route '+id)
  }
})
