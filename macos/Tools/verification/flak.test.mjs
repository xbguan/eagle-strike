import test from 'node:test'
import assert from 'node:assert/strict'
import {missions} from '../nativeRules/campaign.mjs'
import {createGame,enableAssault,step} from '../nativeRules/combat.mjs'
import {warnings} from '../warnings.mjs'

const width=Math.fround(800*16/9),dt=1/60
const fuses=g=>g.shots.filter(s=>s.fuse)
const marks=g=>warnings(g).filter(mark=>mark.kind==='fuse')
const bursts=g=>g.events.filter(e=>e.type==='airburst')

// Isolate a real rotating battery, with no other encounter or player fire.
function arena(mode='standard',assault=true) {
  const g=createGame(width,1,undefined,mode)
  if(assault)enableAssault(g)
  g.nextWave=g.waves.length
  g.nextTarget=g.mission.targets.length
  g.nextEncounter=g.mission.encounters.length
  g.nextDrop=Infinity
  g.player.cooldown=120
  return g
}

function battery(g,x=-155,extra={}) {
  const gun={id:g.nextId++,kind:'fort',x,y:110,D:290,age:0,hp:10,maxHp:10,
    cooldown:0,volley:0,angle:0,flash:0,...extra}
  g.enemies.push(gun)
  return gun
}

function launch(mode) {
  const g=arena(mode)
  const gun=battery(g)
  step(g,dt)
  assert.equal(fuses(g).length,1)
  const [s]=fuses(g)
  const flash=g.events.find(e=>e.type==='salvo' && e.source===gun.id)
  assert.equal(flash.pattern,'fuse')
  assert.equal(s.weapon,'flak')
  assert.equal(s.pattern,'fuse')
  assert.equal(s.aimX,g.player.x)
  assert.equal(s.aimY,g.player.y)
  assert.ok(Math.abs(flash.x+s.vx*s.fuse-s.aimX)<1e-6)
  assert.ok(Math.abs(flash.y+s.vy*s.fuse-s.aimY)<1e-6)
  return {g,s}
}

test('timed flak stays on the original sight, with a safe flight path before detonation',()=>{
  for(const [mode,delay,radius] of [['training',1.52,54],['standard',1.16,54],['veteran',.91,66],['ace',.91,66]]) {
    const {g,s}=launch(mode)
    assert.equal(s.fuse,delay)
    assert.equal(s.radius,radius)
    // Fly into the traveling shell, then move clear of its marked destination.
    g.player.x=s.x
    g.player.y=s.y
    step(g,dt)
    assert.ok(Math.hypot(g.player.x-s.x,g.player.y-s.y)<14)
    const away={mouse:true,x:s.aimX+radius+42,y:s.aimY}
    let progress=0
    while(s.age+dt<delay-1e-8) {
      assert.equal(marks(g).length,1)
      const [mark]=marks(g)
      assert.deepEqual([mark.x,mark.y,mark.rx,mark.ry],[0,650,radius,radius])
      assert.ok(mark.progress>progress && mark.progress<1)
      progress=mark.progress
      assert.equal(g.hits,0)
      assert.equal(g.graze,0)
      assert.equal(bursts(g).length,0)
      step(g,dt,away)
      assert.ok(g.shots.includes(s))
    }
    step(g,dt,away)
    assert.equal(bursts(g).length,1)
    assert.ok(g.time>=delay && g.time<delay+dt)
    assert.equal(g.hits,0)
    assert.equal(marks(g).length,0)
    assert.equal(fuses(g).length,0)
    step(g,dt)
    assert.equal(bursts(g).length,0)
  }
})

test('the marked circle is the exact damage boundary and an airburst cannot crater a ground target',()=>{
  for(const mode of ['standard','ace']) {
    for(const [dx,dy,hits] of [[0,0,1],[1,0,1],[.6,.79,1],[1.001,0,0],[.8,.8,0]]) {
      const {g,s}=launch(mode)
      const time=Math.ceil(s.fuse/dt)*dt
      const depot=battery(g,s.aimX,{kind:'depot',D:400+95*time-s.aimY})
      g.player.x=s.aimX+dx*s.radius
      g.player.y=s.aimY+dy*s.radius
      while(g.time+dt<time-1e-8) step(g,dt)
      assert.equal(g.hits,0)
      step(g,dt)
      assert.equal(g.hits,hits)
      assert.equal(g.player.hp,g.player.maxHp-hits)
      assert.equal(g.events.filter(e=>e.type==='hurt' && e.weapon==='flak').length,hits)
      assert.ok(Math.hypot(depot.x-s.aimX,depot.y-s.aimY)<1e-6)
      assert.equal(depot.hp,depot.maxHp)
      assert.equal(bursts(g).length,1)
      const [event]=bursts(g)
      assert.deepEqual([event.x,event.y,event.size],[s.aimX,s.aimY,s.radius])
      assert.ok(!event.ground)
      assert.ok(!g.events.some(e=>['explode','crash','blast'].includes(e.type)))
    }
  }
})

test('a bomb clears the shell, its warning and the pending hit together',()=>{
  const {g,s}=launch('ace')
  step(g,dt,{bomb:true})
  for(let i=0;i<31 && g.bombs.length;i++) step(g,dt)
  assert.ok(g.time<s.fuse)
  assert.equal(g.bombs.length,0)
  assert.equal(fuses(g).length+marks(g).length,0)
  while(g.time<s.fuse+dt) {
    step(g,dt)
    assert.equal(bursts(g).length,0)
    assert.equal(g.hits,0)
  }
})

test('one fuse per battery and one per screen, no launch into a saturated or reserved lane',()=>{
  const g=arena()
  for(const x of [-350,-180,30,240]) battery(g,x)
  step(g,dt)
  assert.equal(fuses(g).length,1)
  assert.equal(marks(g).length,1)
  assert.equal(g.enemies.filter(e=>e.sentFlak).length,1)
  for(const count of [44,45]) {
    const game=arena()
    battery(game)
    for(let i=0;i<count;i++) game.shots.push({x:500,y:400,vx:0,vy:-1,enemy:false})
    step(game,dt)
    assert.equal(fuses(game).length,Number(count===44))
  }
  for(const reason of ['boss','encounter','near','light','armored']) {
    const game=arena()
    const gun=battery(game)
    if(reason==='boss')game.bossSpawned=true
    if(reason==='encounter') {
      game.nextEncounter=0
      game.mission={...game.mission,encounters:[[.8,'sweep']]}
    }
    if(reason==='near')gun.D=-115
    if(reason==='light')Object.assign(gun,{role:'twinMG',barrel:1})
    if(reason==='armored')gun.armored=true
    step(game,dt)
    assert.equal(fuses(game).length+marks(game).length,0,reason)
  }
})

test('ordinary training, standard and veteran batteries retain their unmodified fan volley',()=>{
  for(const mode of ['training','standard','veteran']) {
    const g=arena(mode,false)
    battery(g)
    step(g,dt)
    assert.equal(g.shots.length,3)
    assert.ok(g.shots.every(s=>s.enemy && s.weapon==='flak' && !s.fuse))
    assert.equal(marks(g).length,0)
    assert.equal(g.nextFlak,undefined)
  }
})

// Observe the entire unopposed deployment, including eight seconds of boss
// fire. This controlled distribution is independent of kills and bomb use.
for(const mode of ['standard','ace']) {
  test(mode+' timed flak stays clear of locks, linked attacks and boss barrages across 22 operations',t=>{
    const distribution=[]
    let armedRoutes=0
    for(const m of missions) {
      const g=createGame(width,m.id,undefined,mode)
      enableAssault(g)
      g.player.cooldown=g.player.invuln=240
      const fired=new Set()
      let detonationCount=0,next=0
      for(let i=0;i<(m.duration+8)*60;i++) {
        step(g,dt)
        for(const e of g.events) {
          if(e.type==='airburst')detonationCount++
          if(e.type!=='salvo' || e.pattern!=='fuse')continue
          assert.ok(!fired.has(e.source),m.title)
          assert.ok(g.time>=next,m.title)
          next=g.nextFlak
          fired.add(e.source)
        }
        const shell=g.shots.find(s=>s.fuse)
        if(!shell)continue
        assert.equal(fuses(g).length,1,m.title)
        assert.equal(marks(g).length,1,m.title)
        assert.ok(!g.tactic && !g.lock && !g.interdiction && !g.counter && !g.bossSpawned,
          m.title+' overlapping warning at '+g.time.toFixed(3))
      }
      assert.ok(g.bossSpawned,m.title)
      assert.equal(detonationCount,fired.size,m.title)
      // On Ace the faster second battery now fires before the relay on route 2.
      assert.equal(fired.size>0,!m.naval && (m.id!==2 || mode==='ace'),m.title)
      if(fired.size)armedRoutes++
      distribution.push(fired.size)
    }
    assert.equal(distribution.length,22)
    assert.equal(armedRoutes,mode==='ace'?14:13)
    t.diagnostic('Timed salvos by mission '+distribution.join(', '))
  })
}
