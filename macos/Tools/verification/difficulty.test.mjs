import test from 'node:test'
import assert from 'node:assert/strict'
import {attackTarget,createGame,step} from '../nativeRules/combat.mjs'

const dt=1/60

// Last Mac build, same flight path and no player fire. Count each surviving
// projectile once, even if it remains visible for several hundred ticks.
const routeBaseline={
  training:[141,91,96,96,115,112,100,110,114,131,130,111,124,125,141,136,145,120,168,150,150,171],
  standard:[254,183,203,193,249,288,275,309,324,336,349,282,341,326,342,369,371,350,462,402,410,480],
  veteran:[296,281,296,332,395,385,376,419,443,476,485,392,480,458,492,505,501,464,637,532,557,642]
}
for(const [mode,counts] of Object.entries(routeBaseline)) {
  test(mode+' route pressure across all 22 missions',()=>{
    const failures=[]
    for(const [index,before] of counts.entries()) {
      const g=createGame(1422,index+1,undefined,mode)
      g.player.cooldown=999
      g.player.hp=g.player.maxHp=1000
      const rounds=new Set()
      const patrol=new Set()
      for(let i=1;i<g.mission.duration*60;i++){
        step(g,dt)
        for(const s of g.shots)if(s.enemy)rounds.add(s.id)
        for(const e of g.enemies){
          if(e.role==='interceptor' && e.volley && !patrol.has(e)){
            assert.equal(attackTarget(g,e).kind,'escort',mode+' escort '+g.mission.id)
          }
          if((e.role==='interceptor' && e.volley)||e.role==='cutter'||e.role==='flanker')patrol.add(e)
        }
      }
      assert.equal(g.bossSpawned,false)
      const roles=[...patrol].map(e=>e.role)
      const active=mode!=='training'
      assert.equal(roles.filter(r=>r==='interceptor').length,Number(active && g.mission.objective==='escort'))
      assert.equal(roles.filter(r=>r==='cutter').length,Number(active && g.mission.naval))
      assert.equal(roles.filter(r=>r==='flanker').length,active && index===21 ? 4 : mode==='veteran' && index===14 ? 2 : 0)
      for(const e of patrol)assert.ok(e.volley>0,mode+' '+(index+1)+' '+e.role)
      if(mode==='training' ? rounds.size!==before : rounds.size<=before)
        failures.push([index+1,before,rounds.size])
    }
    assert.deepEqual(failures,[])
  })
}

test('standard boss openings that previously missed the increase',()=>{
  for(const [id,before] of [[4,27],[5,24],[6,24],[7,34],[12,21],[15,38],[18,56],[19,44]]){
    assert.ok(encounter(id,'standard').shots>before,'mission '+id)
  }
})

test('every mission escalates from standard to veteran and respects disabled mounts',()=>{
  for(let id=1;id<=22;id++){
    const base=encounter(id,'standard'),elite=encounter(id,'veteran')
    assert.ok(elite.shots>base.shots,'opening '+id)
    for(const mode of ['standard','veteran']){
      const core=encounter(id,mode,true)
      assert.ok(core.attacks.length>0,mode+' core '+id)
    }
  }
})

test('lead is bounded and only builds during a push, after the opening',()=>{
  for(const mode of ['standard','veteran']){
    const g=createGame(1422,4,undefined,mode)
    g.waves=[]
    g.nextTarget=g.mission.targets.length
    g.nextEncounter=g.mission.encounters.length
    const sector=g.mission.duration/g.mission.sectors.length
    g.time=sector*1.1
    step(g,.1,{x:-500,mouse:true})
    assert.equal(g.leadX,0)
    g.time=sector*1.6
    step(g,.2,{x:500,mouse:true})
    assert.ok(g.leadX>0 && g.leadX<=105)
    step(g,.2,{x:-500,mouse:true})
    assert.ok(g.leadX<0 && g.leadX>=-105)
    g.time=sector*2.01
    step(g,dt)
    assert.equal(g.leadX,0)
  }
})

test('suppression cancels the cutter follow-up, including after guns recover',()=>{
  const g=createGame(1422,8,undefined,'veteran')
  g.player.cooldown=g.player.invuln=200
  let boat
  while(!g.bossSpawned && !boat){
    step(g,dt)
    boat=g.enemies.find(e=>e.role==='cutter' && e.burst)
  }
  assert.ok(boat)
  assert.equal(boat.burst.left,2)
  g.suppressedUntil=g.time+.5
  step(g,.55)
  assert.equal(boat.burst,null)
  assert.ok(!g.events.some(e=>e.kind==='boat' && e.pattern==='burst'))
})

test('carrier deck guns hold fire when a bombing run crosses the muzzle',()=>{
  const g=createGame(1422,10,undefined,'veteran')
  g.time=g.mission.duration+4
  g.waves=[]
  g.nextTarget=g.mission.targets.length
  g.nextEncounter=g.mission.encounters.length
  g.player.cooldown=10
  step(g,dt)
  const boss=g.enemies.find(e=>e.kind==='boss')
  boss.age=4
  boss.volley=2
  boss.cooldown=0
  g.player.x=120
  g.player.y=210
  step(g,dt)
  const guns=g.events.filter(e=>e.type==='salvo' && e.kind==='boss')
  assert.ok(guns.length>0)
  for(const gun of guns)assert.ok(Math.hypot(gun.x-120,gun.y-210)>95)
  assert.equal(g.hits,0)
})

test('veteran cruiser covers the short approach with the intact far battery',()=>{
  for (const side of [-1,1]) {
    const g=createGame(1422,7,undefined,'veteran')
    g.time=g.mission.duration+4
    g.waves=[]
    g.nextEscort=3
    g.nextTarget=g.mission.targets.length
    g.nextEncounter=g.mission.encounters.length
    g.player.cooldown=10
    step(g,dt)
    const boss=g.enemies.find(e=>e.kind==='boss')
    boss.age=4
    g.player.x=side*97
    g.player.y=255
    for(const intact of [true,false]){
      if(!intact)boss.mounts[side<0?1:0].hp=0
      boss.cooldown=0
      step(g,dt)
      const far=g.events.filter(e=>e.type==='salvo' && (e.x-boss.x)*side<0)
      assert.equal(far.some(e=>Math.abs(e.heading-Math.atan2(g.player.x-e.x,g.player.y-e.y))<.001),intact)
    }
  }
})

// Isolate each boss from route enemies, power-ups and differences in kill times.
// Fire for a fixed window at a plane that stays in the same lane.
function encounter(id,mode,disarmed=false) {
  const g=createGame(1422,id,undefined,mode)
  g.waves=[]
  g.nextDrop=Infinity
  g.nextEscort=3
  g.nextTarget=g.mission.targets.length
  g.nextEncounter=g.mission.encounters.length
  g.time=g.mission.duration
  g.player.cooldown=30
  g.player.hp=g.player.maxHp=100
  step(g,dt)
  const boss=g.enemies.find(e=>e.kind==='boss')
  const rounds=new Set()
  const attacks=[]
  if (disarmed) {
    boss.phase=g.lastStrikePhase=2
    for(const m of boss.mounts)m.hp=0
  }
  for(let i=1;i<=720;i++) {
    step(g,dt)
    for(const s of g.shots) if(s.enemy)rounds.add(s.id)
    for(const e of g.events) if(e.type==='salvo' && e.kind==='boss') {
      if(disarmed)assert.equal(e.x,boss.x,'disabled gun fired')
      attacks.push(i)
    }
  }
  return {shots:rounds.size,hits:g.hits,hp:boss.maxHp,attacks}
}

// Pre-tuning 12 s totals for training. Retain the opening salvo timing,
// projectile count independently of the other modes.
test('training retains the original opening and projectile counts',()=>{
  const shots=[25,10,35,18,16,16,24,34,20,37,37,14,30,16,20,29,18,35,27,41,16,31]
  for(let id=1;id<=22;id++){
    const training=encounter(id,'training')
    assert.equal(training.shots,shots[id-1],'mission '+id)
    assert.equal(training.attacks[0],[2,4,5,12,14,17,21].includes(id) ? 268 : 210)
  }
})

// Original boss HP, intact firing total and disarmed phase-two firing total.
const baseline={
  standard:[[220,34,55],[229,15,40],[238,42,24]],
  veteran:[[275,36,66],[286,15,55],[298,56,33]]
}
for(const id of [1,2,3]) {
  test('mission '+id+' puts more pressure on fixed lanes without padding health',()=>{
    for(const disarmed of [false,true]){
      let previous=0
      for(const mode of ['standard','veteran']){
        const [hp,intact,core]=baseline[mode][id-1]
        const before=disarmed ? core : intact
        const after=encounter(id,mode,disarmed)
        const label=mode+' disarmed='+disarmed+' '+before+' to '+after.shots
        assert.equal(after.hp,hp)
        assert.ok(after.shots>before && after.shots>previous,label)
        assert.ok(after.hits>=2,label+' hits='+after.hits)
        previous=after.shots
      }
    }
  })
}

for(const id of [7,13]) {
  test('mission '+id+' veteran ship signals its follow-up, tracks no movement and respects a disabled gun',()=>{
    const g=createGame(1422,id,undefined,'veteran')
    g.waves=[]
    g.nextDrop=Infinity
    g.nextEscort=3
    g.nextTarget=g.mission.targets.length
    g.nextEncounter=g.mission.encounters.length
    g.time=g.mission.duration
    g.player.cooldown=10
    step(g,dt)
    const boss=g.enemies.find(e=>e.kind==='boss')
    boss.age=3
    boss.volley=1
    boss.cooldown=0
    step(g,dt)
    assert.equal(g.lock?.source,boss)
    assert.ok(g.events.some(e=>e.type==='sight'))
    const {x,y,delay}=g.lock
    assert.ok(delay>=.6)
    boss.mounts[0].hp=0
    step(g,delay-.04,{x:220,mouse:true})
    assert.ok(g.player.x>200)
    assert.equal(g.shots.filter(s=>s.pattern==='lock').length,0)
    step(g,.35,{x:220,mouse:true})
    const tracked=g.shots.filter(s=>s.pattern==='lock')
    assert.equal(tracked.length,1)
    const shot=tracked[0]
    assert.ok(shot.x>boss.x)
    assert.ok(Math.abs(shot.x+(y-shot.y)*shot.vx/shot.vy-x)<.001)
    assert.equal(g.lock,null)
  })
}
