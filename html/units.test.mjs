import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, step, unitModel, specialUnits } from './combat.mjs'
import { tacticLabel, clearApproach } from './tactics.mjs'
import { makeModel, animateEnemyModel } from './models.mjs'
import { missions } from './campaign.mjs'

const dt=1/60

test('the central HUD yields to an incoming formation or battery only during entry',()=>{
  for(const role of ['flame','heavy','column']){
    const e={role,x:128,y:83}
    const g={width:1422,enemies:[e]}
    assert.ok(clearApproach(g))
    e.y=206
    assert.ok(!clearApproach(g))
    e.y=90
    e.x=578
    assert.ok(!clearApproach(g))
  }
})

// Isolate a real deployment, preserving its mission clock, scroll and difficulty.
function encounter(role,mode='standard') {
  const g=createGame(1200,5,undefined,mode)
  g.nextEncounter=g.mission.encounters.length
  g.player.cooldown=100
  g.player.x=-135
  g.player.y=600
  g.waves=role==='column' ? g.waves : []
  g.nextTarget=role==='column' ? g.mission.targets.length :
    g.mission.targets.findIndex(([d])=>d===specialUnits[5][role])
  assert.ok(g.nextTarget>=0)
  if (role==='column') {
    g.nextWave=specialUnits[5].column
    g.time=g.waves[g.nextWave][0]
  } else g.time=(g.mission.targets[g.nextTarget][0]-480)/95
  step(g,dt)
  g.waves=[]
  g.nextTarget=g.mission.targets.length
  assert.equal(g.enemies[0]?.role,role)
  return g
}

function until(g,ready) {
  for(let i=0;i<540;i++) {
    if (ready()) return
    step(g,dt)
  }
  assert.fail('deployment did not reach requested state')
}

test('a flame port warns first, fires once per jet and burns along its visible axis',()=>{
  for(const mode of ['training','standard','veteran']) {
    const g=encounter('flame',mode)
    const e=g.enemies[0]
    assert.equal(unitModel(e),'burner')
    until(g,()=>e.jet)
    assert.equal(e.jet.active,false)
    assert.match(tacticLabel(g),/喷火/)
    const start=g.time
    until(g,()=>e.jet.active)
    assert.ok(g.time-start>.65)
    assert.equal(g.hits,0)
    assert.equal(g.events.filter(event=>event.type==='jet').length,1)
    assert.equal(e.jet.dx,0)
    assert.equal(e.jet.dy,1)
    until(g,()=>g.hits)
    assert.ok(e.y+e.jet.reach>=g.player.y)
    until(g,()=>!e.jet)
    assert.equal(g.hits,1)
  }
})

test('a flame lock cannot follow an evasion, burn through a bomb or ignore suppression',()=>{
  for(const action of ['dodge','bomb','suppress']) {
    const g=encounter('flame')
    const e=g.enemies[0]
    until(g,()=>e.jet)
    if(action==='dodge') {
      step(g,.4,{x:250})
      until(g,()=>e.jet.active)
      assert.equal(e.jet.dx,0)
    } else if(action==='bomb') {
      step(g,.55,{bomb:true})
      assert.equal(e.hp,0)
    } else {
      until(g,()=>e.jet.active)
      g.suppressedUntil=g.time+2
      step(g,dt)
      assert.equal(e.jet,null)
    }
    step(g,1.3)
    assert.equal(g.hits,0)
  }
})

test('a heavy tank parks, fires from two distinct muzzles and can be bombed',()=>{
  const g=encounter('heavy')
  const e=g.enemies[0]
  assert.equal(unitModel(e),'siege')
  assert.ok(e.hp>5)
  assert.ok(e.driveSpeed>0)
  until(g,()=>e.volley)
  assert.equal(e.driveSpeed,0)
  const salvos=g.events.filter(event=>event.type==='salvo')
  assert.equal(salvos.length,2)
  assert.equal(g.shots.length,2)
  assert.ok(g.shots.every(s=>s.weapon==='shell'))
  const model=makeModel('siege')
  model.rotation.y=e.angle
  animateEnemyModel(model,e,g.time)
  model.updateMatrixWorld()
  const gun=model.getObjectByName('turret')
  const points=gun.geometry.attributes.position
  // Find the centres of the actual two tip faces and project to game space.
  for (const side of [-1,1]) {
    const face=[]
    for (let i=0;i<points.count;i++) {
      if(points.getZ(i)>47 && points.getX(i)*side>0) face.push(i)
    }
    const centre=gun.position.clone().set(0,0,0)
    for (const i of face) centre.add(centre.clone().fromBufferAttribute(points,i))
    centre.multiplyScalar(1/face.length).applyMatrix4(gun.matrixWorld)
    const salvo=salvos[side<0?0:1]
    assert.ok(Math.abs(salvo.x-e.x-centre.x)<.5)
    assert.ok(Math.abs(salvo.y-e.y-centre.z*Math.cos(Math.PI/6)+centre.y*.5)<.5)
  }
  until(g,()=>e.volley===2)
  assert.equal(e.driveSpeed,0)
  assert.equal(g.shots.filter(s=>s.pattern==='arc').length,4)
  step(g,.55,{bomb:true,x:e.x})
  assert.equal(e.hp,0)
})

test('a mobile fire section converges, fires in sequence and respects a radio blackout',()=>{
  const g=encounter('column')
  assert.equal(g.enemies.length,3)
  assert.deepEqual(g.enemies.map(unitModel),['raider','leader','raider'])
  const [a,b,c]=g.enemies
  const span=c.x-a.x
  step(g,1)
  assert.ok(c.x-a.x<span)
  assert.ok(a.x<b.x && b.x<c.x)
  until(g,()=>b.volley)
  assert.equal(a.volley+c.volley,0)
  until(g,()=>a.volley+c.volley===1)
  g.jammedUntil=g.time+1
  step(g,.8)
  assert.equal(a.volley+c.volley,1)
  until(g,()=>a.volley+c.volley===2)
})

test('every scheduled section and battery enters play on all three difficulties with supplies intact',()=>{
  for(const mode of ['training','standard','veteran']) {
    for(const {id} of missions) {
      const g=createGame(1440,id,undefined,mode)
      const plan=specialUnits[id] || {}
      const seen=new Set(), cargo=[]
      const label=mode+' '+id
      // Follow each route without shooting to observe every deployment.
      g.player.cooldown=g.player.invuln=120
      while(g.time<g.mission.duration+1 && g.status==='playing' && !g.bossSpawned) {
        step(g,dt)
        for(const e of g.enemies) {
          if(e.age!==dt) continue
          if(e.cargo) cargo.push(e.cargo)
          if(e.role) seen.add(e)
        }
      }
      assert.ok(g.bossSpawned,label)
      assert.deepEqual(cargo,[...g.mission.cargo].slice(0,Math.ceil((g.waves.length-1)/4)),label)
      for(const role of ['heavy','flame','column']) {
        const units=[...seen].filter(e=>e.role===role)
        assert.equal(units.length,plan[role]!=null ? role==='column' ? 3 : 1 : 0,label+' '+role)
        if(!units.length) continue
        if(role==='column') {
          assert.deepEqual(units.map(unitModel),['raider','leader','raider'],label)
          assert.deepEqual(units.map(e=>e.slot),[-1,0,1],label)
          assert.ok(units.every(e=>e.volley),label)
        } else {
          assert.equal(units[0].D,plan[role],label)
          assert.ok(units[0].volley>0,label+' '+role)
        }
      }
    }
  }
})
