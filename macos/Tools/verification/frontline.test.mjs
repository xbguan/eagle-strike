import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,step,unitModel,enableAssault} from '../nativeRules/combat.mjs'
import {onLand} from '../world/shore.mjs'

const dt=1/60
function isolated(id,mode='standard') {
  const g=createGame(1422,id,undefined,mode)
  g.waves=[]
  g.nextDrop=g.player.cooldown=Infinity
  g.nextEncounter=g.mission.encounters.length
  g.player.hp=g.player.maxHp=500
  return g
}

test('ordinary rounds deflect from plate, inflict chip damage and stop, AP penetrates',()=>{
  for(const weapon of ['', 'wing', 'c']){
    const g=isolated(4)
    g.nextTarget=g.mission.targets.length
    const e={id:100,kind:'tank',armored:true,D:180,x:0,y:220,hp:5,maxHp:5,age:0,flash:0,cooldown:9}
    g.enemies.push(e)
    g.shots.push({x:0,y:235,vx:0,vy:-900,weapon})
    step(g,dt)
    if(weapon==='c'){
      assert.equal(e.hp,2)
      assert.equal(g.shots[0].pierced,e)
    }else{
      assert.ok(e.hp<5 && e.hp>=4.98)
      assert.equal(g.shots.length,0)
      assert.ok(g.events.some(v=>v.type==='hit' && v.pattern==='ricochet'))
    }
    assert.equal(g.breaches,0)
  }
})

test('crewed AA sites on both banks stay on land and fire across the route',()=>{
  for(const id of [1,4,7,9,13,14,16,19]){
    const g=isolated(id)
    const seen=new Set(),fired=new Set()
    while(g.time<g.mission.duration-1){
      step(g,dt)
      for(const e of g.enemies)if(e.bankSide && !seen.has(e)){
        seen.add(e)
        for(const x of [-33,0,33])for(const y of [-28,0,28])
          assert.ok(onLand(g.mission,e.x+x,e.y+y,g.distance),[id,e.x,e.D,x,y].join('/'))
      }
      for(const v of g.events)if(v.type==='salvo'){
        for(const e of seen)if(e.id===v.source && Math.abs(Math.sin(v.heading))>.28)fired.add(e.bankSide)
      }
    }
    assert.equal(fired.size,2,'mission '+id)
    assert.ok([...seen].some(e=>unitModel(e)==='fieldMG'))
    assert.ok([...seen].some(e=>unitModel(e)==='fort'))
  }
})

test('ordinary routes have destructible rocket posts and trucks keep moving',()=>{
  for(const id of [12,15,17,18,20,21,22]){
    const g=isolated(id)
    let post=false,truck=false
    while(g.time<g.mission.duration){
      step(g,dt)
      for(const e of g.enemies){
        if(unitModel(e)==='roofRocket' && e.volley && e.roofBroken===false)post=true
        if(unitModel(e)==='launcher' && e.driveLength)truck=true
      }
    }
    assert.ok(post && truck,'mission '+id)
  }
})

test('all campaign bosses alternate timed fire, surviving weapons only',()=>{
  for(const mode of ['standard','veteran','ace'])for(let id=1;id<=22;id++){
    const g=isolated(id,mode)
    if(mode==='ace')enableAssault(g)
    g.nextTarget=g.mission.targets.length
    g.time=g.mission.duration
    step(g,dt)
    const boss=g.enemies.find(e=>e.kind==='boss')
    boss.mounts[0].hp=0
    const types=new Set()
    for(let i=0;i<840;i++){
      if(i===420)boss.phase=2
      step(g,dt)
      for(const v of g.events)if(v.battery){
        assert.notEqual(v.port,-1)
        types.add(v.weapon)
      }
    }
    assert.ok(types.size>=2,mode+' '+id)
  }
})

test('patrol hulls stay dry throughout their drive and halt before firing',()=>{
  for(const id of [1,4,7,9,13,14,16,19]){
    const g=isolated(id)
    const tanks=new Set()
    while(g.time<g.mission.duration){
      step(g,dt)
      for(const e of g.enemies)if(e.patrol){
        tanks.add(e)
        for(const x of [-32,0,32])for(const y of [-29,0,29])
          assert.ok(onLand(g.mission,e.x+x,e.y+y,g.distance),[id,e.x,e.D,x,y].join('/'))
        if(g.events.some(c=>c.type==='salvo' && c.source===e.id))assert.equal(e.driveSpeed,0)
      }
    }
    assert.ok(tanks.size>0 && [...tanks].every(e=>e.volley && e.driveAt===.5),'mission '+id)
  }
})

test('searchlights rotate on dry land and a destroyed lamp never returns',()=>{
  for(const id of [9,15]){
    const g=isolated(id)
    const samples=new Map()
    while(g.time<g.mission.duration){
      step(g,dt)
      for(const e of g.enemies)if(e.role==='lamp' && e.y>30){
        if(!samples.has(e.id)){
          assert.equal(unitModel(e),'lamp')
          for(const x of [-26,26])for(const y of [-23,23])
            assert.ok(onLand(g.mission,e.x+x,e.y+y,g.distance))
          samples.set(e.id,e.aimAngle)
        }
        if(e.y>185){
          assert.ok(Math.abs(e.aimAngle-samples.get(e.id))>.01)
          g.bombs.push({id:g.nextId++,x:e.x,y:e.y,vy:0,life:dt})
          step(g,dt)
          assert.ok(!g.enemies.includes(e))
        }
      }
    }
    assert.equal(samples.size,4)
  }
})

test('late long guns fire from the extended barrel and their loss cuts support',()=>{
  for(const id of [21,22]){
    const g=isolated(id)
    let hit=false
    while(g.time<g.mission.duration){
      step(g,dt)
      const e=g.enemies.find(u=>u.role==='longGun')
      if(!e)continue
      const cue=g.events.find(v=>v.type==='salvo' && v.source===e.id)
      if(!cue)continue
      const dx=cue.x-e.x,dz=(cue.y-e.y+14.15)/Math.sqrt(.75)+4
      assert.ok(Math.abs(Math.hypot(dx,dz)-Math.hypot(78,5.5))<1e-6)
      g.bombs.push({id:g.nextId++,x:e.x,y:e.y,vy:0,life:dt})
      step(g,dt)
      assert.ok(!g.enemies.includes(e) && g.silenced)
      hit=true
      break
    }
    assert.ok(hit,'mission '+id)
  }
})
