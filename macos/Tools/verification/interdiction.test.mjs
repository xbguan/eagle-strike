import assert from 'node:assert/strict'
import test from 'node:test'
import {createGame,enableAssault,step,unitModel} from '../nativeRules/combat.mjs'
import {fleet} from '../nativeRules/hangar.mjs'
import {missions} from '../nativeRules/campaign.mjs'
import {onLand} from '../world/shore.mjs'
import {warnings} from '../warnings.mjs'

const width=Math.fround(800*16/9),dt=1/60
const mines=g=>g.enemies.filter(e=>e.role==='buoy')
const fired=(g,gun)=>g.events.some(e=>e.type==='salvo' && e.source===gun.id)

// Let the actual waves reach their cue before opening fire. Never inject a
// kill, a projectile or a special encounter into the simulation.
function observe(id,mode='ace',plane=0,assault=true) {
  const g=createGame(width,id,fleet[plane],mode)
  if(assault)enableAssault(g)
  g.player.cooldown=g.player.invuln=240
  return g
}

function signal(g,role,x=0) {
  while(!g.bossSpawned && g.time<g.mission.duration) {
    step(g,dt,{mouse:true,x,y:650})
    if(g.interdiction?.source.role===role) {
      assert.equal(unitModel(g.interdiction.source),role)
      return g.interdiction
    }
  }
  assert.fail(g.mode+' '+g.mission.title+' missing '+role)
}

function shootAt(g,target,height) {
  if(Math.abs(g.player.x-target.x)<14 && g.player.cooldown>100)g.player.cooldown=0
  step(g,dt,{mouse:true,x:target.x,y:target.y+height})
}

test('forest and alpine guns lift their nets before firing from an exposed turret',()=>{
  for(const id of [2,14]) {
    const g=observe(id)
    const c=signal(g,'ambush')
    const gun=c.source
    assert.ok(gun.deploy<.05)
    assert.ok(warnings(g).some(m=>m.kind==='ray'))
    let intermediate=false
    while(g.interdiction===c) {
      step(g,dt)
      if(gun.deploy>.2 && gun.deploy<.8)intermediate=true
      if(gun.deploy<1)assert.ok(!fired(g,gun))
    }
    assert.ok(intermediate)
    assert.equal(gun.deploy,1)
    assert.ok(Number.isFinite(gun.aimAngle))
    assert.ok(fired(g,gun))
  }
})

test('dive bombers descend, fire two spaced bursts along a frozen bearing and pull out',()=>{
  for(const id of [3,8,19,22]) {
    const g=observe(id)
    const c=signal(g,'diver')
    const plane=c.source
    assert.equal(plane.kind,'bomber')
    const times=[]
    let depth=0
    while(g.interdiction===c) {
      const lock=warnings(g).find(m=>m.kind==='lock')
      assert.deepEqual([lock.x,lock.y],[0,650])
      step(g,dt)
      depth=Math.max(depth,plane.plunge)
      if(fired(g,plane))times.push(g.time)
    }
    assert.equal(times.length,2)
    assert.ok(times[1]-times[0]>=.23)
    assert.equal(depth,1)
    for(let i=0;i<55;i++)step(g,dt)
    assert.equal(plane.plunge,0)
    assert.ok(plane.fired)
  }
})

test('rangefinders redirect one gun and killing the station cancels the pending volley',()=>{
  for(const id of [15,18,21,22]) {
    const g=observe(id)
    const c=signal(g,'rangefinder')
    assert.notEqual(c.gun,c.source)
    assert.ok(['fort','tank'].includes(c.gun.kind))
    const branch=structuredClone(g)
    while(g.interdiction===c)step(g,dt)
    assert.ok(fired(g,c.gun),g.mission.title)
    const {source,gun}=branch.interdiction
    while(branch.interdiction) {
      shootAt(branch,source,180)
      assert.ok(!fired(branch,gun))
    }
    assert.equal(source.hp,0)
    assert.ok(gun.hp>0)
    assert.equal(source.signal,0)
    assert.ok(!warnings(branch).some(m=>m.kind==='ray'))
  }
})

function drop(g,x=0) {
  const c=signal(g,'minelayer',x)
  const locks=warnings(g).filter(m=>m.kind==='lock')
  assert.equal(locks.length,2)
  // Reverse the pilot's course after acquisition. The two release points
  // must remain fixed even with the night fighter's longer warning.
  while(g.interdiction===c) step(g,dt,{mouse:true,x:-x,y:650})
  const pair=mines(g)
  assert.equal(pair.length,2)
  assert.deepEqual(pair.map(m=>[m.x,m.y]),locks.map(m=>[m.x,m.y]))
  assert.ok(Math.abs(pair[1].x-pair[0].x-208)<1e-6)
  assert.equal(c.source.x,c.x)
  assert.equal(c.source.y,c.y)
  return pair
}

test('both marked releases and the drifting mine footprints remain in water at either screen edge',()=>{
  for(const id of [8,19])for(const plane of [0,5])for(const mode of ['standard','ace'])for(const x of [-660,660]) {
    const g=observe(id,mode,plane)
    const pair=drop(g,x)
    let armed=false
    for(let tick=0;tick<460 && mines(g).length;tick++) {
      for(const m of pair) {
        assert.equal(unitModel(m),'buoy')
        for(const dx of [-23,0,23])for(const dy of [-36,0,36])
          assert.ok(!onLand(g.mission,m.x+dx,m.y+dy,g.distance),[id,mode,plane,x,m.x].join(' '))
      }
      step(g,dt)
      if(g.interdiction?.mines) {
        armed=true
        const layer=g.enemies.find(e=>e.role==='minelayer')
        if(layer)for(const mine of pair)assert.ok(mine.y-layer.y>=80,'minelayer must clear both armed mines')
        const circles=warnings(g).filter(m=>m.kind==='zone')
        assert.equal(circles.length,2)
        assert.ok(circles[1].x-circles[0].x>circles[0].rx+circles[1].rx+28)
      }
    }
    assert.ok(armed)
    assert.equal(mines(g).length,0)
    assert.equal(g.events.filter(e=>e.type==='explode' && e.kind==='boat' && !e.ground).length,2)
  }
})

test('either mine can be shot after its fuse warning starts with the minelayer alive',()=>{
  for(const id of [8,19])for(const side of [0,1]) {
    const g=observe(id,'ace',5)
    const target=drop(g)[side]
    const layer=g.enemies.find(e=>e.role==='minelayer')
    for(let tick=0;tick<200 && !g.interdiction?.mines;tick++)
      step(g,dt,{mouse:true,x:target.x,y:target.y+185})
    const cue=g.interdiction
    assert.ok(cue?.mines)
    assert.ok(layer.hp>0 && layer.plunge===0 && target.y-layer.y>=80)
    while(target.hp && g.time<cue.next)shootAt(g,target,185)
    assert.ok(g.time<cue.next && !target.hp)
    assert.ok(g.events.some(e=>e.type==='explode' && e.kind==='boat' && e.x===target.x && e.points>0))
  }
})

test('intercepting the minelayer prevents deployment and primary fire can destroy each live mine',()=>{
  for(const id of [8,19]) {
    const g=observe(id,'ace',5)
    const c=signal(g,'minelayer')
    while(g.interdiction===c)shootAt(g,c.source,180)
    assert.equal(c.source.hp,0)
    for(let n=0;n<140;n++) {
      assert.equal(mines(g).length,0)
      step(g,dt)
    }
    const h=observe(id,'ace',5)
    const pair=drop(h).sort((a,b)=>Math.abs(b.x)-Math.abs(a.x))
    for(const mine of pair) {
      for(let n=0;n<75 && mine.hp;n++)shootAt(h,mine,140)
      assert.equal(mine.hp,0)
      assert.ok(h.events.some(e=>e.type==='explode' && e.kind==='boat' && e.x===mine.x && e.points>0))
    }
    assert.equal(mines(h).length,0)
    assert.equal(h.progress,0)
  }
})

test('fast cutters appear once per naval route and no assault replacement leaks into normal training',()=>{
  const roleSet=new Set(['diver','ambush','minelayer','buoy','rangefinder','convoy'])
  for(const m of missions)for(const mode of ['training','standard']) {
    if(!m.naval && mode==='standard')continue
    const g=observe(m.id,mode,0,false)
    const cutters=new Set()
    while(!g.bossSpawned) {
      step(g,dt)
      for(const e of g.enemies) {
        assert.ok(!roleSet.has(e.role))
        if(e.role!=='cutter')continue
        assert.equal(unitModel(e),'cutter')
        assert.equal(e.kind,'boat')
        cutters.add(e)
      }
    }
    assert.equal(cutters.size,Number(mode==='standard' && m.naval))
    for(const e of cutters)assert.ok(e.volley>0 && e.driveAt>0 && Number.isFinite(e.aimAngle))
  }
})
