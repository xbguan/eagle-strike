import test from 'node:test'
import assert from 'node:assert/strict'
import {missions,sideMission,recordVictory,awardSortie} from '../nativeRules/campaign.mjs'
import {createGame,createSurvival,enableAssault,skipToBoss,step} from '../nativeRules/combat.mjs'
import {fleet,equipment,readHangar,settle} from '../nativeRules/hangar.mjs'
import {tacticLabel} from '../nativeRules/tactics.mjs'
import {warnings} from '../warnings.mjs'
import {beginCounter,fireCounter} from '../nativeRules/assault.mjs'
import {load,save,start,tick} from '../rules.mjs'

const dt=1/60
function launch(id,plane=0,mode='ace') {
  const g=createGame(1422,id,equipment(readHangar(),plane),mode)
  enableAssault(g)
  return g
}

test('every operation offers two valid airborne targets before its boss',()=>{
  for(const m of missions) {
    const trace=[]
    for(const choice of ['source','supply']) {
      const g=launch(m.id)
      assert.ok(g.assault && g.mission.intel && g.mission.operation)
      g.time=m.orderAt-.01
      g.nextEncounter=g.mission.encounters.findIndex(([at])=>at===m.orderAt)
      assert.ok(g.nextEncounter>=0,m.title)
      g.nextWave=g.waves.length
      g.nextTarget=m.targets.length
      step(g,dt)
      const marks=warnings(g).map(v=>v.kind)
      assert.ok(marks.includes('source') && marks.includes('cache'),m.title)
      g.tactic[choice].hp=0
      step(g,dt)
      assert.equal(g.disrupted,choice==='source')
      assert.equal(g.orderResult,choice==='source'?'intercept':'supply')
      assert.ok(g.battleReport)
      assert.equal(g.pickups.some(drop=>drop.kind==='power'),choice==='supply')
      assert.equal(g.tactic,null)
      trace.push(g.battleReport)
    }
    assert.notEqual(trace[0],trace[1])
  }
})

test('boss practice begins with isolated defenses and does not accrue rewards',()=>{
  for(const m of missions) {
    const g=createGame(1422,m.id)
    g.practice=true
    skipToBoss(g)
    step(g,dt)
    assert.deepEqual(g.enemies.map(e=>e.kind),['boss'])
    assert.equal(g.escorts.length+g.pickups.length,0)
    assert.equal(g.tactic,null)
    g.status='won'
    g.score=99900
    const h=readHangar(),records={}
    settle(h,g)
    awardSortie(h,g,{id:m.id,day:5})
    recordVictory(records,g)
    assert.deepEqual(h,readHangar())
    assert.deepEqual(records,{})
  }
  for(const g of [createSurvival(1422),createGame(1422,3,undefined,'ace',sideMission(missions[2]))]){
    enableAssault(g)
    assert.ok(!g.assault)
  }
})

test('attack bonuses are earned once, only on assault victories',()=>{
  for(const active of [true,false]) {
    const g=active ? launch(1) : createGame()
    const h=readHangar()
    g.score=1500
    g.valor=1200
    g.status='won'
    settle(h,g)
    settle(h,g)
    assert.equal(h.parts,160+90+(active ? 12 : 0))
  }
})

function battery() {
  return {id:99,kind:'boss',hp:500,x:0,y:140,phase:1,raids:0,mounts:[{hp:40,offset:-80},{hp:40,offset:80}]}
}

test('interception skips exactly the first beat of the first counter',()=>{
  for(const m of missions) {
    const g=launch(m.id),boss=battery()
    g.bossCadence=1
    g.disrupted=true
    for(const start of [1,0,0]) {
      const trace=[]
      beginCounter(g,boss,1)
      assert.equal(g.counter.index,start,m.title)
      while(g.counter) {
        const c=g.counter
        trace.push(c.index)
        g.time=c.next
        fireCounter(g,()=>{},()=>({}))
      }
      assert.deepEqual(trace,m.sequence.map((_,i)=>i).slice(start))
      assert.ok(boss.cooldown>0)
    }
  }
})

test('a destroyed battery cannot consume a counter or fire a substitute shot',()=>{
  const g=launch(1),boss=battery()
  g.bossCadence=1
  beginCounter(g,boss,1)
  boss.mounts[0].hp=boss.mounts[1].hp=0
  fireCounter(g,assert.fail,assert.fail)
  assert.equal(g.counter,null)
  assert.deepEqual(warnings(g),[])
  assert.ok(boss.cooldown>0 && boss.cooldown<1)
  g.events.length=0
  assert.equal(beginCounter(g,boss,1),false)
  assert.equal(g.counter,null)
  assert.equal(g.events.length,0)
})

test('broken side orders keep a full warning for the next available gun',()=>{
  const g=launch(4),boss=battery()
  g.bossCadence=1
  beginCounter(g,boss,1)
  g.time=g.counter.next
  boss.mounts[0].hp=0
  fireCounter(g,assert.fail,assert.fail)
  assert.equal(g.counter.index,1)
  assert.ok(g.counter.next-g.time>=g.counter.beat-1e-8)
  assert.deepEqual(warnings(g).filter(w=>w.kind==='ray').map(w=>w.x),[80])
  g.time=g.counter.next
  const hits=[]
  fireCounter(g,(state,e,x)=>hits.push(x),assert.fail)
  assert.deepEqual(hits,[80])
  assert.equal(g.counter.index,2)
})

test('late interception still earns one missed beat when all side guns are lost',()=>{
  const g=launch(1),boss=battery()
  g.disrupted=true
  g.bossCadence=1
  for(const mount of boss.mounts) mount.hp=0
  assert.equal(beginCounter(g,boss,1),true)
  assert.ok(boss.cooldown>0 && boss.cooldown<1)
  assert.equal(g.counter,null)
  assert.equal(g.events.length,0)
  assert.equal(beginCounter(g,boss,1),false)
})

test('only ace takes a fresh snapshot between beats and never follows a pilot after the warning',()=>{
  for(const mode of ['veteran','ace']){
    const g=launch(1,0,mode),boss=battery()
    g.bossCadence=1
    const first=g.player.x
    beginCounter(g,boss,1)
    g.player.x+=176
    assert.equal(g.counter.x,first)
    g.time=g.counter.next
    fireCounter(g,()=>{},assert.fail)
    assert.equal(g.counter.x,mode==='ace'?g.player.x:first)
    const marks=warnings(g)
    assert.ok(marks.some(w=>w.kind==='ray'))
    g.player.x+=92
    assert.deepEqual(warnings(g),marks)
  }
})

test('ace counters shorten the beat but retain their warning and minimum range',()=>{
  for(const phase of [1,2]) {
    const intervals=[]
    for(const mode of ['veteran','ace']) {
      const g=launch(1,0,mode),boss=battery()
      boss.phase=phase
      g.bossCadence=1
      beginCounter(g,boss,1)
      const c=g.counter
      intervals.push(c.beat)
      assert.ok(c.next-g.time>=.9)
      g.time+=c.delay*.5
      assert.ok(warnings(g).every(v=>Math.abs(v.progress-.5)<1e-6))
      g.player.y=boss.y+c.rise
      g.time=c.next
      assert.deepEqual(warnings(g),[])
      fireCounter(g,assert.fail,assert.fail)
      assert.ok(g.counter.next-g.time>=.4)
    }
    assert.ok(intervals[1]<intervals[0])
  }
})

test('disarmed bosses resume hull fire, never firing from lost guns or a dead hull',()=>{
  for(const mode of ['standard','veteran','ace']) {
    for(const m of missions) {
      const g=launch(m.id,0,mode)
      g.time=m.duration
      g.nextTarget=m.targets.length
      g.nextEncounter=g.mission.encounters.length
      g.nextWave=g.waves.length
      g.nextEscort=3
      g.nextDrop=g.player.cooldown=Infinity
      step(g,dt)
      const boss=g.enemies.find(e=>e.kind==='boss')
      for(const mount of boss.mounts) mount.hp=0
      let fired=0
      for(let i=0;i<420;i++) {
        step(g,dt)
        for(const mark of warnings(g))if(mark.kind==='ray')assert.equal(mark.x,boss.x)
        for(const cue of g.events)if(cue.type==='salvo' && cue.source===boss.id) {
          assert.equal(cue.x,boss.x)
          fired++
        }
      }
      assert.ok(fired>0,mode+' '+m.id)
    }
  }
  const g=launch(1),boss=battery()
  beginCounter(g,boss,1)
  g.time=g.counter.next
  boss.hp=-2
  fireCounter(g,assert.fail,assert.fail)
  assert.equal(g.counter,null)
})

test('22 distinct counterattacks fire along announced rays and honor damaged mounts',()=>{
  const patterns=new Set()
  for(const m of missions) {
    const g=launch(m.id)
    const boss=battery()
    const trace=[]
    beginCounter(g,boss,1)
    g.player.x=411
    while(g.counter) {
      g.time=g.counter.next
      const rays=warnings(g).filter(v=>v.kind==='ray')
      assert.ok(rays.length>0)
      const fire=(state,e,x,y,n,speed,spread,angle,pattern)=>{
        const ray=rays.find(mark=>mark.x===x && mark.y===y)
        assert.ok(ray)
        assert.equal(angle,Math.atan2(ray.rx,ray.ry))
        trace.push([x,n,speed,spread,angle,pattern])
      }
      const launchWing=(state,kind,x,y)=>{
        trace.push([kind,x,y])
        return {}
      }
      fireCounter(g,fire,launchWing)
    }
    assert.ok(trace.length>1)
    patterns.add(JSON.stringify(trace))
  }
  assert.equal(patterns.size,22)
  const g=launch(1),boss=battery()
  beginCounter(g,boss,1)
  assert.equal(warnings(g).filter(v=>v.kind==='ray').length,2)
  boss.mounts[0].hp=0
  assert.deepEqual(warnings(g).filter(v=>v.kind==='ray').map(v=>v.x),[80])
  boss.mounts[1].hp=0
  assert.deepEqual(warnings(g),[])
  g.time=g.counter.next
  fireCounter(g,assert.fail,assert.fail)
})

test('grazes are counted once per passing round, while direct hits break a chain',()=>{
  const g=launch(1,1)
  const sample=x=>({id:g.nextId++,x,y:649,vx:0,vy:240,enemy:true,weapon:'tracer'})
  g.shots.push(sample(21))
  for(let i=0;i<9;i++) step(g,dt)
  assert.equal(g.graze,1)
  assert.equal(g.valor,30)
  assert.ok(g.rapidUntil>g.time)
  g.chain=4
  g.chainUntil=g.time+2
  g.shots.push(sample(1))
  step(g,dt)
  assert.equal(g.chain,0)
  assert.equal(g.hits,1)
  assert.equal(g.graze,1)
})

test('specialties affect real aircraft, with no change to legacy heavy rounds',()=>{
  assert.equal(new Set(fleet.map(p=>p.specialty)).size,6)
  for(const use of [false,true]) {
    const g=use ? launch(1,3) : createGame(1422,1,equipment(readHangar(),3),'veteran')
    step(g,dt)
    assert.ok(g.shots.some(s=>s.weapon===(use?'c':'heavy')))
  }
  const normal=launch(1,0), night=launch(1,5)
  for(const g of [normal,night]) beginCounter(g,battery(),1)
  assert.ok(night.counter.delay>normal.counter.delay+.3)

  const enemy=(g,x,y)=>({id:g.nextId++,kind:'fighter',hp:1,maxHp:1,x,y,angle:0,
    age:0,flash:0,cooldown:10,volley:0,launched:1,speed:0})
  const falcon=launch(1,0)
  for(const x of [-80,0,80]) {
    falcon.enemies.push(enemy(falcon,x,380))
    falcon.shots.push({id:falcon.nextId++,x,y:381,vx:0,vy:-50,enemy:false})
  }
  step(falcon,dt)
  assert.equal(falcon.chain,3)
  assert.equal(falcon.player.weapon,'w')

  const gull=launch(1,2)
  const tank={...enemy(gull,0,400),kind:'tank',D:0,hp:100,maxHp:100}
  gull.enemies.push(tank)
  gull.bombs.push({x:0,y:400,vy:0,life:.01})
  step(gull,dt)
  assert.equal(gull.precision,1)
  assert.equal(tank.hp,26)

  const goose=launch(1,4)
  goose.enemies.push(enemy(goose,-128,755))
  step(goose,dt)
  assert.ok(goose.shots.some(s=>s.weapon==='tail'))
})

test('native bridge separates assault, practice and legacy routes in isolated profiles',()=>{
  const history=Object.fromEntries(missions.map(m=>[m.id,{score:20000,stars:3,seconds:110}]))
  for(const [mode,key] of ['training','standard','veteran','ace'].entries()) {
    load(JSON.stringify({mode,[key]:history}))
    for(const m of missions) {
      assert.equal(JSON.parse(start(m.id,0,1422)).assault,key==='ace')
      assert.equal(JSON.parse(start(m.id,4,1422)).assault,true)
      const before=save()
      const practice=JSON.parse(start(m.id,5,1422))
      assert.ok(practice.practice && !practice.assault)
      const frame=JSON.parse(tick(dt,0,650,0,0,0,1))
      assert.equal(frame.units.length,1)
      assert.equal(frame.units[0].kind,'boss')
      assert.equal(save(),before)
    }
  }
})

test('counter advice follows surviving batteries and safe distance',()=>{
  const boss={x:0,y:120,mounts:[{hp:0},{hp:0}]}
  const g={player:{x:0,y:600},mission:{sequence:['cross'],gambit:'夹击'},time:0,
    counter:{boss,index:0,span:60,rise:20,next:1,delay:1,x:0,y:600}}
  assert.equal(warnings(g).length,0)
  assert.match(tacticLabel(g),/反击受阻/)
  boss.mounts[1].hp=1
  assert.equal(warnings(g).filter(w=>w.kind==='ray').length,1)
  assert.match(tacticLabel(g),/脱离锁定点/)
  g.player.y=145
  assert.equal(warnings(g).length,0)
  assert.match(tacticLabel(g),/反击受阻/)
})
