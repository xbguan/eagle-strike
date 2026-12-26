import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,step} from '../nativeRules/combat.mjs'

const dt=1/60
function airspace() {
  const g=createGame()
  g.nextWave=g.waves.length
  g.nextTarget=g.mission.targets.length
  g.nextEncounter=g.mission.encounters.length
  g.player.cooldown=Infinity
  return g
}

function aircraft(id,x,kind,variant='') {
  return {id,kind,variant,x,y:490,hp:1,maxHp:1,age:0,angle:0,flash:0,
    speed:150,launched:1,cooldown:.04,volley:0}
}

for(const [kind,variant] of [['fighter',''],['fighter','leader'],['fighter','wingman'],
  ['bomber',''],['bomber','rotor']]) {
  test((variant || kind)+' losses descend harmlessly and each impact once',()=>{
    const g=airspace()
    const ids=[11,12,13,14]
    for(const [i,id] of ids.entries()) {
      const e=aircraft(id,(i-2)*150,kind,variant)
      g.enemies.push(e)
      g.shots.push({id:g.nextId++,x:e.x,y:e.y,vx:0,vy:-80,enemy:false})
    }
    step(g,dt)
    assert.deepEqual(g.enemies,[])
    assert.ok(!g.events.some(e=>e.type==='crash'))
    const losses=g.events.filter(e=>e.type==='explode')
    assert.equal(losses.length,ids.length)
    assert.deepEqual(new Set(losses.filter(e=>e.falling).map(e=>e.source)),new Set(ids))
    assert.deepEqual(new Set(g.falling.map(e=>e.id)),new Set(ids))
    const score=g.score,crashes=[]
    assert.equal(score,ids.length*(kind==='fighter' ? 100 : 300))
    // Follow a wreck through the player's collision volume and fire through it.
    const wreck=g.falling.find(e=>e.id===ids[2])
    g.player.x=wreck.x
    g.player.y=wreck.y
    g.shots.push({id:g.nextId++,x:wreck.x,y:wreck.y,vx:0,vy:-80,enemy:false})
    for(let tick=0;tick<120;tick++) {
      step(g,dt,{mouse:true,x:wreck.x,y:wreck.y})
      assert.equal(g.shots.length,1)
      assert.ok(!g.events.some(e=>e.type==='salvo' || e.type==='hit' || e.type==='explode'))
      crashes.push(...g.events.filter(e=>e.type==='crash'))
    }
    assert.equal(g.hits,0)
    assert.equal(g.score,score)
    assert.equal(g.kills,ids.length)
    assert.deepEqual(g.falling,[])
    assert.equal(crashes.length,ids.length)
    assert.deepEqual(new Set(crashes.map(e=>e.source)),new Set(ids))
    for(const crash of crashes) {
      assert.equal(crash.kind,kind)
      assert.ok(Math.abs(crash.x)<g.width/2 && crash.y>490 && crash.y<800)
    }
  })
}

test('blast distance, airframe and hit location determine airborne breakup',()=>{
  for(const [kind,weapon,offset,bank,falling] of [
    ['fighter','bomb',0,false,false],['fighter','bomb',125,false,true],['bomber','bomb',0,false,true],
    ['fighter','c',0,false,false],['fighter',undefined,13,true,false],['fighter',undefined,13,false,true]
  ]) {
    for(const id of [11,12,13]) {
      const g=airspace()
      const e=aircraft(id,0,kind)
      if(bank) e.age=.75
      g.enemies.push(e)
      if(weapon==='bomb') g.bombs.push({x:offset,y:e.y,vy:0,life:dt/2})
      else g.shots.push({id:g.nextId++,x:offset,y:e.y,vx:0,vy:-80,enemy:false,weapon})
      step(g,dt)
      assert.deepEqual(g.enemies,[])
      assert.ok(!g.events.some(v=>v.type==='crash'))
      const losses=g.events.filter(v=>v.type==='explode' && v.kind===kind)
      assert.deepEqual(losses.map(v=>[v.source,v.falling]),[[id,falling]],kind+' '+(weapon || 'gun')+' '+offset)
      const expected=falling ? [id] : []
      assert.deepEqual(g.falling.map(v=>v.id),expected)
      const crashes=[]
      for(let tick=0;tick<120;tick++) {
        step(g,dt)
        for(const v of g.events) if(v.type==='crash') crashes.push(v.source)
      }
      assert.deepEqual(crashes,expected)
      assert.equal(g.kills,1)
      assert.equal(g.score,kind==='fighter' ? 100 : 300)
    }
  }
})
