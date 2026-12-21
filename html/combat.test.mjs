import test from 'node:test'
import assert from 'node:assert/strict'
import { objectiveStatus, tacticLabel } from './tactics.mjs'
import { animateBossModel, animateEnemyModel, makeModel } from './models.mjs'
import { createGame, createSurvival, flightDelta, fortressScale, specialUnits, step } from './combat.mjs'
import { missions, sectorAt, ratings, recordVictory, awardSortie, dailyFlight, sideTask } from './campaign.mjs'
import { soundtrack, previewPart, scoreBeat } from './soundtrack.mjs'
import { fleet, modules, prices, readHangar, equipment, trialEquipment, upgrade, settle, upgradeSupport, rescue } from './hangar.mjs'

const dt = 1 / 60

test('an isolated stall spreads travel across frames without losing combat time',()=>{
  for (const id of [14,21,22]) {
    const g=createGame(1280,id)
    for (const t of [0,1/144,1/60,.0167,.0334]) assert.equal(flightDelta(g,t),t)
    const input={x:500,y:650,mouse:true}
    step(g,flightDelta(g,5*dt),input)
    assert.ok(g.player.x<=90.001)
    assert.ok(g.distance<=95/30+.001)
    for (let i=0;i<30;i++) {
      const delta=flightDelta(g,dt)
      assert.ok(delta<=dt*1.15)
      step(g,delta,input)
    }
    assert.ok(Math.abs(g.time-35*dt)<1e-9)
    assert.ok(Math.abs(g.distance-95*35*dt)<1e-8)
    assert.equal(g.pendingTime,0)
  }
})

test('sustained slow frames keep a bounded backlog and retries start clean',()=>{
  const g=createGame()
  let elapsed=0
  for (let i=0;i<100;i++) {
    elapsed+=flightDelta(g,.12)
    assert.ok(g.pendingTime<=.09)
  }
  assert.equal(flightDelta(createGame(),dt),dt)
  for (let i=0;i<45;i++) elapsed+=flightDelta(g,dt)
  assert.ok(Math.abs(elapsed-12-45*dt)<1e-9)
  assert.equal(g.pendingTime,0)
})

test('player follows the pointer, stays inside resized screen and fires automatically', () => {
  const game = createGame(1400)
  step(game, dt, { x: 600, y: 0 })
  assert.ok(game.player.x > 0 && game.player.bank > 0)
  assert.equal(game.shots.length, 2)
  assert.ok(game.shots.every(s => !s.enemy && s.vy < 0))
  game.width = 380
  for (let i = 0; i < 120; i++) step(game, dt, { x: 600, y: -1000 })
  assert.ok(game.player.x <= 143 && game.player.y >= 40)
  assert.equal(game.distance, game.time * 95)
})

test('simultaneous impacts cost one life, and defeat freezes the game', () => {
  const game = createGame()
  const hit = () => {
    for (let i = 0; i < 3; i++) {
      game.shots.push({ x: 0, y: game.player.y, vx: 0, vy: 0, enemy: true })
    }
    step(game, dt, game.player)
  }
  hit()
  hit()
  assert.equal(game.player.hp, game.player.maxHp - 1)
  game.player.hp = 1
  game.player.invuln = 0
  hit()
  assert.equal(game.status, 'lost')
  assert.equal(game.events.at(-1).type, 'lose')
  const time = game.time
  step(game, dt, { x: 300, y: 200, bomb: true })
  assert.equal(game.time, time)
  assert.deepEqual(game.events, [])
})

test('bomb detonation clears bullets and only damages enemies inside its radius', () => {
  const game = createGame()
  const input = { x: 0, y: 650 }
  step(game, dt, { ...input, bomb: true })
  assert.equal(game.player.bombs, 2)
  assert.equal(game.bombs.length, 1)
  game.shots.push({ x: -350, y: 300, enemy: true, vx: 0, vy: 0 })
  for (const x of [80, 380]) {
    game.enemies.push({ kind: 'tank', x, y: 300, hp: 6, flash: 0, cooldown: 2 })
  }
  for (let i = 0; i < 40 && game.bombs.length; i++) step(game, dt, input)
  assert.equal(game.bombs.length, 0)
  assert.ok(game.events.some(e => e.type === 'blast'))
  assert.ok(!game.shots.some(s => s.enemy))
  assert.equal(game.enemies.filter(e => e.kind === 'tank').length, 1)
  assert.equal(game.kills, 1)
})

test('pickups restore health and ammunition without exceeding limits', () => {
  const game = createGame()
  game.player.hp -= 1
  game.player.bombs = 2
  for (const kind of ['repair', 'bomb', 'bomb']) {
    game.pickups.push({ x: 0, y: game.player.y, kind })
  }
  step(game, dt, game.player)
  assert.equal(game.player.hp, game.player.maxHp)
  assert.equal(game.player.bombs, 3)
  assert.equal(game.pickups.length, 0)
})

test('all waves and both boss phases can be beaten at desktop and phone sizes', () => {
  for (const width of [380, 1200, 1600]) {
    const game = createGame(width)
    const kinds = new Set()
    for (let i = 0; i < 150 * 60 && game.status === 'playing'; i++) {
      for (const enemy of game.enemies) kinds.add(enemy.kind === 'boss' ? enemy.phase : enemy.kind)
      const target = game.enemies.find(e => e.kind === 'boss') ||
        game.enemies.filter(e => e.y < 500).sort((a, b) => b.y - a.y)[0]
      step(game, dt, { x: target?.x || 0, y: 630 + 90 * Math.sin(game.time * 2), bomb: game.time > 82 && i % 135 === 0 })
    }
    assert.deepEqual(kinds, new Set(['fighter', 'bomber', 'tank', 'fort', 'depot', 1, 2]))
    assert.equal(game.status, 'won', 'width ' + width + ', time ' + game.time)
    assert.equal(game.events.at(-1).type, 'win')
    assert.ok(game.score > 0)
  }
})

test('one bomb command cannot spend two charges in a long frame', () => {
  const game = createGame()
  step(game, 0.8, { bomb: true })
  assert.equal(game.events.filter(e => e.type === 'bomb').length, 1)
  assert.equal(game.player.bombs, 2)
  assert.equal(game.bombs.length, 0)
})

test('stationary players can be defeated without synthetic damage', () => {
  const game = createGame()
  for (let i = 0; i < 30 * 80 && game.status === 'playing'; i++) step(game, 1 / 30)
  assert.equal(game.status, 'lost')
  assert.equal(game.player.hp, 0)
})

test('explosions distinguish moving aircraft from targets anchored to the ground', () => {
  for (const kind of ['fighter','depot','boss']) {
    const game = createGame()
    const ground = kind === 'depot'
    game.enemies.push({kind,x:0,y:240,hp:1,maxHp:1,cooldown:1,age:0,D:ground ? 160 : undefined})
    game.shots.push({x:kind === 'boss' ? 160 : 0,y:kind === 'boss' ? 10 : 240,vx:0,vy:0,enemy:false})
    if (kind === 'boss') game.enemies[0].age = 1
    step(game,dt,game.player)
    const explosion = game.events.find(e => e.type === 'explode')
    assert.equal(explosion.kind,kind)
    assert.equal(explosion.ground,ground)
  }
})

// Acquire targets at 10 Hz. Dodge using only visible shot vectors and aim at live batteries.
function fly(g,n,altitude=620) {
  const boss=g.enemies.find(e=>e.kind==='boss')
  if(n%6===0) {
    const target=boss||g.enemies.filter(e=>e.y<500).sort((a,b)=>b.y-a.y)[0]
    const supply=g.pickups.find(p=>p.y>495 && p.y<710)
    const mount=boss?.mounts.find(m=>m.hp>0)
    const aim=mount ? boss.x+mount.offset*fortressScale(g.width) : target?.x
    g.control={x:supply?.x??aim??0,y:supply?.y??altitude+90*Math.sin(g.time*2)}
  }
  let {x,y}=g.control
  const p=g.player
  if(!p.invuln) {
    const threats=g.shots.filter(s=>s.enemy&&Math.hypot(s.x-p.x,s.y-p.y)<170)
    const zones=g.tactic && !g.tactic.fired ? g.tactic.zones : []
    if(threats.length || zones.length) {
      let best=Infinity
      const limit=g.width/2-47
      for(const dx of [0,-56,56,-110,110]) for(const dy of [0,54,-54]){
        const tx=Math.max(-limit,Math.min(limit,dx ? p.x+dx : g.control.x))
        const ty=Math.min(740,Math.max(445,dy ? p.y+dy : g.control.y))
        let cost=Math.min(150,Math.abs(tx-g.control.x))*.48+Math.abs(ty-g.control.y)*.16
        for(const a of zones) {
          const d=((tx-a.x)/(a.rx+15))**2+((ty-a.y)/(a.ry+15))**2
          if(d<1) cost+=240*(1-d)
        }
        for(const s of threats) {
          for(const t of [.055,.115,.22,.32]){
            const f=Math.min(1-Math.exp(-17*t),1200*t/(Math.hypot(tx-p.x,ty-p.y)||1))
            const d=Math.hypot(p.x+(tx-p.x)*f-s.x-s.vx*t,p.y+(ty-p.y)*f-s.y-s.vy*t)
            cost+=Math.max(0,34-d)*(1-t*2)*14
          }
        }
        if(cost<best){best=cost;x=tx;y=ty}
      }
    }
  }
  const strike=g.breaches<g.mission.breachQuota && g.enemies.some(e=>
    e.armored && e.y>90 && Math.hypot(e.x-p.x,e.y+46-(p.y-300))<196)
  return {x,y,bomb:strike || (boss?.age>2&&n%135===0)}
}

test('the whole campaign can be cleared with every objective on phone and desktop', () => {
  assert.equal(missions.length,22)
  for (const mission of missions) {
    for (const width of [380,1200,1600]) {
      const run = mission.code + ' at ' + width
      // Try two actual flight paths: moving batteries change the timing of crossfire.
      let game,phases
      for (const altitude of [620,632]) {
        game=createGame(width,mission.id)
        phases=new Set()
        for (let frame=0; frame<150*60 && game.status==='playing'; frame++) {
          const boss=game.enemies.find(e=>e.kind==='boss')
          if (boss) phases.add(boss.phase)
          step(game,dt,fly(game,frame,altitude))
        }
        if (ratings(game)===3) break
      }
      assert.equal(game.status,'won',run)
      assert.equal(game.nextTarget,mission.targets.length,run)
      assert.equal(game.nextWave,game.waves.length,run)
      assert.equal(ratings(game),3,run)
      assert.deepEqual([...phases],mission.id===22 ? [1,2,3] : [1,2],run)
      assert.equal(game.events.filter(e=>e.type==='win').length,1,run)
      if (mission.objective==='score') assert.equal(game.progress,game.score)
      const elapsed = game.time
      step(game,.3,{bomb:true})
      assert.equal(game.time,elapsed,run)
      assert.equal(game.events.length,0,run)
    }
  }
})

test('escort losses do not count as a rescue and retries start without carry-over', () => {
  const mission = missions.find(m=>m.objective==='escort')
  const game = createGame(1200,mission.id)
  while (!game.escorts.length && game.time<8) step(game,dt)
  const ally = game.escorts[0]
  assert.ok(ally)
  while (ally.y>730) step(game,dt)
  for (let i=0; i<ally.maxHp; i++) {
    game.shots.push({ x:ally.x, y:ally.y, vx:0, vy:0, enemy:true })
    step(game,.5)
  }
  assert.equal(game.escorts.length,0)
  assert.equal(game.progress,0)
  assert.equal(game.status,'playing')
  const retry = createGame(1200,mission.id)
  assert.equal(retry.progress,0)
  assert.equal(retry.nextEscort,0)
  assert.deepEqual(retry.escorts,[])
  assert.throws(()=>createGame(1200,missions.length+1),RangeError)
})

test('carrier losses end the battle before a bomb can score twice', () => {
  const mission = missions.find(m=>m.bossType==='carrier')
  const game = createGame(1200,mission.id)
  game.enemies.push(
    { kind:'boss', bossType:'carrier', x:0, y:155, hp:12, maxHp:300, age:4, angle:0, flash:0, cooldown:1 },
    { kind:'fighter', x:32, y:142, hp:2, age:1, launched:1, speed:179, cooldown:1 }
  )
  game.bombs.push({ x:0, y:150, vy:0, life:.01 })
  step(game,dt)
  assert.equal(game.status,'won')
  assert.equal(game.kills,1)
  assert.equal(game.events.at(-1).type,'win')
  assert.equal(game.events.find(e=>e.type==='explode').bossType,'carrier')
})

test('replays keep each mission best and a defeat never overwrites the record', () => {
  const records = {}
  const game = {mission:missions[1],player:{hp:4},progress:1,status:'won',score:8800,time:72.5}
  recordVictory(records,game)
  game.player.hp = 1
  game.progress = 0
  game.time = 78
  game.score = 9000
  recordVictory(records,game)
  game.status = 'lost'
  game.score = 10000
  game.time = 45
  recordVictory(records,game)
  assert.deepEqual(records,{2:{stars:3,score:9000,seconds:73}})
  game.status = 'won'
  game.mission = missions[21]
  recordVictory(records,game)
  assert.deepEqual(records[22],{stars:1,score:10000,seconds:45})
  assert.deepEqual(records[2],{stars:3,score:9000,seconds:73})
})

test('marked flights drop auxiliary weapons, separate from rescue supplies', () => {
  const game=createGame(1000,9)
  game.time=game.waves[1][0]-.01
  game.nextWave=1
  step(game,dt)
  const lead=game.enemies.find(e=>e.cargo)
  assert.equal(lead.cargo,game.mission.cargo[0])
  lead.slot=null
  lead.x=0
  lead.y=260
  lead.hp=1
  game.shots.push({x:0,y:260,vx:0,vy:0})
  step(game,dt)
  const power=game.pickups.find(e=>e.kind==='power')
  assert.equal(power.weapon,lead.cargo)
  power.y=game.player.y
  step(game,dt)
  assert.ok(game.events.some(e=>e.type==='power'))
  assert.equal(game.progress,0)
  assert.equal(game.player.power,10)
  assert.equal(game.player.bombs,3)
  step(game,dt)
  assert.equal(game.shots.filter(s=>s.weapon==='w').length,2)
  game.player.power=.01
  step(game,dt)
  assert.equal(game.player.weapon,'')
  assert.equal(game.player.power,0)
})

test('cannon hits two different targets once and rockets turn towards a visible target', () => {
  const game=createGame(1000)
  const target=y=>({x:0,y,kind:'bomber',hp:10,age:0,cooldown:1})
  game.enemies.push(target(510),target(410))
  game.player.cooldown=1
  game.player.power=1
  game.player.weapon='c'
  step(game,.23)
  assert.deepEqual(game.enemies.map(e=>e.hp),[7,7])
  game.player.weapon='r'
  game.player.auxiliary=0
  game.enemies[0].x=114
  game.enemies[1].x=114
  step(game,.06)
  const rockets=game.shots.filter(s=>s.weapon==='r')
  assert.equal(rockets.length,2)
  assert.ok(rockets.every(s=>s.vx>0))
})

test('destroying a side battery scores once and disables only that firing position', () => {
  const mission=missions.find(m=>m.bossType==='train')
  const game=createGame(1200,mission.id)
  game.time=mission.duration
  game.nextWave=game.waves.length
  game.nextTarget=mission.targets.length
  game.player.cooldown=10
  step(game,dt)
  const boss=game.enemies.find(e=>e.kind==='boss')
  boss.age=3
  game.time+=3
  step(game,dt)
  for(let n=0;n<20;n++) game.shots.push({x:boss.x-119,y:boss.y,vx:0,vy:0})
  step(game,dt)
  assert.equal(game.score,450)
  assert.equal(game.events.filter(e=>e.type==='chain').length,1)
  assert.deepEqual(boss.mounts.map(m=>m.hp),[0,16])
  boss.cooldown=0
  step(game,dt)
  assert.equal(game.shots.filter(s=>s.enemy).length,4)
  assert.ok(game.shots.every(s=>s.x>boss.x-12))
})

test('transport loses side volleys when both hardpoints are gone', () => {
  const game=createGame(1200,20)
  game.time=game.mission.duration
  game.nextWave=game.waves.length
  game.nextTarget=game.mission.targets.length
  game.player.cooldown=10
  step(game,dt)
  const boss=game.enemies.find(e=>e.kind==='boss')
  function volley() {
    boss.age=3
    boss.volley=0
    boss.cooldown=0
    game.shots=[]
    step(game,dt)
    return game.shots.length
  }
  const intact=volley()
  for (const mount of boss.mounts) mount.hp=0
  const disabled=volley()
  assert.ok(disabled>0 && disabled<intact)
})

test('falling airframes leave combat and make one impact without scoring twice', () => {
  const game=createGame()
  game.player.cooldown=1
  game.enemies.push({kind:'bomber',x:8,y:280,angle:.25,speed:120,hp:1,cooldown:1,age:0})
  game.shots.push({x:8,y:280,vx:0,vy:0})
  step(game,dt)
  assert.equal(game.enemies.length,0)
  assert.equal(game.falling.length,1)
  step(game,.9)
  assert.equal(game.events.filter(e=>e.type==='crash').length,1)
  assert.equal(game.falling.length,0)
  assert.equal(game.kills,1)
  assert.equal(game.score,300)
})

test('legacy stars seed the workshop once and upgrades are limited to their own airframe', () => {
  const store=readHangar(null,14)
  assert.equal(store.parts,440)
  for (let id=0;id<fleet.length;id++) {
    for (const [index,item] of modules.entries()) {
      assert.equal(equipment(store,id)[item.key],fleet[id][item.key])
      const other=equipment(store,(id+1)%fleet.length)
      store.parts=prices.reduce((sum,cost)=>sum+cost,0)
      for (const cost of prices) {
        const before=store.parts
        assert.ok(upgrade(store,id,index))
        assert.equal(store.parts,before-cost)
      }
      assert.deepEqual(equipment(store,(id+1)%fleet.length),other)
      store.parts=1000
      assert.equal(upgrade(store,id,index),false)
      assert.equal(store.parts,1000)
      assert.equal(equipment(store,id)[item.key],fleet[id][item.key]+item.step*prices.length)
    }
  }
  store.active=5
  assert.deepEqual(readHangar(JSON.parse(JSON.stringify(store)),66),store)
  const invalid=readHangar({active:32,parts:0,levels:[[-8,6,null,1]]})
  assert.deepEqual(invalid.levels[0],[0,0,0,1])
  assert.equal(invalid.active,0)
  assert.equal(upgrade(invalid,0,0),false)
  assert.equal(invalid.parts,0)
})

test('armor, ammunition, speed and firing rate upgrades change the next flight', () => {
  const hangar=readHangar()
  const before=createGame(1200,1,equipment(hangar))
  hangar.parts=500
  modules.forEach((_,n)=>upgrade(hangar,0,n))
  const after=createGame(1200,1,equipment(hangar))
  assert.equal(after.player.maxHp,before.player.maxHp+1)
  assert.equal(after.player.bombs,before.player.bombs+1)
  for(const g of [before,after]) step(g,dt,{x:530})
  assert.ok(after.player.x>before.player.x)
  assert.ok(after.player.cooldown<before.player.cooldown)
  after.pickups.push({kind:'bomb',x:after.player.x,y:650})
  step(after,dt)
  assert.equal(after.player.bombs,4)
  const owl=createSurvival(900,fleet[5])
  owl.pickups.push({kind:'power',weapon:'r',x:0,y:650})
  step(owl,dt)
  assert.equal(owl.player.power,14)
  const heavy=createGame(900,9,fleet[3])
  step(heavy,dt)
  assert.ok(heavy.shots.some(shot=>shot.weapon==='heavy'))
})

test('survival survives repeated boss encounters and scrolling terrain wraps without touching campaign', () => {
  for (const width of [390,1200]) {
    const g=createSurvival(width)
    const encounters=new Map()
    let x=0,y=650
    for(let n=0;n<240*60;n++) {
      const enemy=g.enemies.find(e=>e.kind==='boss')
      if (enemy) encounters.set(g.survival.wave,enemy.bossType)
      if (n%6===0) {
        const target=g.pickups.find(p=>p.y>495 && p.y<710) || enemy ||
          g.enemies.filter(e=>e.y<500).sort((a,b)=>b.y-a.y)[0]
        x=target?.x??0
        y=target && g.pickups.includes(target) ? target.y : 620+90*Math.sin(g.time*2)
      }
      step(g,dt,{x,y,bomb:enemy?.age>2 && n%135===0})
      assert.ok(!g.events.some(e=>e.type==='win'))
      assert.ok(g.waves.length<=6)
    }
    assert.equal(g.status,'playing')
    assert.ok(g.survival.wave>=11)
    assert.ok(g.survival.lap>=20480)
    assert.equal(encounters.get(5),'plane')
    assert.equal(encounters.get(10),'wing')
    assert.equal(ratings(g),0)
    assert.equal(createGame(width).waves[0][0],.4)
  }
})

test('survival defeat pays once, keeps best score and resets run state on retry', () => {
  const g=createSurvival(900)
  const hangar=readHangar()
  settle(hangar,g)
  assert.equal(hangar.parts,160)
  for (let i=0;i<150*60 && g.status==='playing';i++) step(g,dt)
  assert.equal(g.status,'lost')
  settle(hangar,g)
  assert.ok(hangar.best>0)
  assert.equal(hangar.best,g.score)
  assert.equal(hangar.wave,g.survival.wave)
  assert.equal(hangar.parts,160+Math.floor(g.score/150))
  const parts=hangar.parts
  settle(hangar,g)
  assert.equal(hangar.parts,parts)
  const next=createSurvival(900)
  assert.equal(next.survival.wave,1)
  assert.equal(next.score,0)
  assert.equal(next.player.hp,next.player.maxHp)
  settle(hangar,{status:'won',score:1500})
  assert.equal(hangar.parts,parts+90)
  assert.equal(hangar.best,g.score)
})

test('campaign boss durability rises from training to the final encounter', () => {
  let previous=0
  for (const mission of missions) {
    const g=createGame(1200,mission.id)
    g.time=mission.duration
    step(g,dt)
    const boss=g.enemies.find(e=>e.kind==='boss')
    assert.ok(boss.maxHp>previous,'mission '+mission.code+' boss durability')
    previous=boss.maxHp
  }
})

test('campaign difficulty changes boss durability, incoming fire and recovery', () => {
  const values=['training','standard','veteran'].map(mode=>{
    const g=createGame(1200,22,fleet[0],mode)
    g.time=g.mission.duration
    step(g,dt)
    const boss=g.enemies.find(e=>e.kind==='boss')
    g.enemies=[boss]
    boss.age=4
    boss.cooldown=0
    g.shots=[{x:g.player.x,y:g.player.y,vx:0,vy:0,enemy:true}]
    step(g,dt)
    const shot=g.shots.find(s=>s.enemy)
    return [boss.maxHp, Math.hypot(shot.vx,shot.vy),g.player.invuln]
  })
  const [a,b,c]=values
  assert.ok(a[0]<b[0] && b[0]<c[0])
  assert.ok(a[1]<b[1] && b[1]<c[1])
  assert.ok(a[2]>b[2] && b[2]>c[2])
})

test('mouse steering reverses immediately, settles without overshoot and retains airframe handling',()=>{
  for (const plane of fleet) {
    const g=createGame(1200,1,plane)
    step(g,dt,{mouse:true,x:400,y:650})
    const initial=g.player.x
    step(g,dt,{mouse:true,x:-200,y:650})
    assert.ok(g.player.x<initial)
    for(let i=0;i<14;i++) {
      const x=g.player.x
      step(g,dt,{mouse:true,x:-200,y:650})
      assert.ok(g.player.x<=x && g.player.x>=-200)
    }
    assert.ok(g.player.x<-199,plane.name)
  }
})

test('arrow key travel is stable across refresh rates and diagonal movement',()=>{
  for (const hz of [30,60,120]) for (const axisY of [0,-1]) {
    const g=createGame()
    for(let i=0;i<hz/2;i++) step(g,1/hz,{axisX:1,axisY})
    assert.ok(Math.abs(Math.hypot(g.player.x,g.player.y-650)-320)<1e-6)
  }
})

function sortie(support,supportLevel) {
  const g=createGame(1200,1,{...fleet[0],support,supportLevel})
  g.waves=[]
  g.player.cooldown=10
  return g
}

function dummy(x,y,kind='fighter') {
  return {x,y,kind,hp:40,age:0,flash:0,cooldown:10}
}

test('wingmen follow on both flanks, stay in bounds and fire alongside each pickup',()=>{
  for (const weapon of ['w','r','c']) {
    const g=sortie('wing')
    g.pickups.push({x:0,y:650,kind:'power',weapon})
    step(g,dt)
    assert.equal(g.wingmen.length,2)
    assert.deepEqual(g.shots.map(s=>s.x),g.wingmen.map(w=>w.x))
    assert.ok(g.shots.every(s=>s.weapon==='wing' && s.vy<0))
    step(g,.33,{x:300,y:380})
    assert.ok(g.shots.some(s=>s.weapon===weapon))
    assert.ok(g.wingmen[0].x<g.player.x && g.wingmen[1].x>g.player.x)
    assert.ok(g.wingmen.every(w=>w.y>g.player.y && w.y<500 && w.bank>0))
    g.width=380
    step(g,.5,{x:500,y:800})
    assert.ok(g.wingmen.every(w=>Math.abs(w.x)<190 && w.y<800))
  }
})

test('tail turret tracks the closest aircraft behind the player and ignores ground targets',()=>{
  const g=sortie('tail')
  g.player.y=300
  const front=dummy(0,210), tank=dummy(50,400,'tank')
  g.enemies.push(front,tank)
  step(g,dt)
  assert.equal(g.shots.length,0)
  const near=dummy(110,520), far=dummy(-140,610)
  g.enemies.push(far,near)
  step(g,dt)
  const shot=g.shots[0]
  assert.ok(shot.weapon==='tail' && shot.vx>0 && shot.vy>0)
  near.x+=85
  step(g,.34)
  assert.deepEqual(g.enemies.map(e=>e.hp),[40,40,40,38])
})

test('laser pierces all aligned targets once per pulse and preserves pickup drops',()=>{
  const g=sortie('laser')
  const cargo={...dummy(0,300),cargo:'r',hp:3}
  g.enemies.push(dummy(5,430),cargo,dummy(0,60,'tank'),dummy(85,200),dummy(0,750))
  step(g,.5)
  assert.deepEqual(g.enemies.map(e=>e.hp),[35,35,40,40])
  assert.equal(g.events.filter(e=>e.type==='hit' && e.weapon==='laser').length,3)
  assert.equal(g.pickups[0].weapon,'r')
  assert.equal(g.kills,1)
  step(g,1.05)
  assert.deepEqual(g.enemies.map(e=>e.hp),[30,30,40,40])
})

test('flame cone widens with distance but leaves distant targets untouched',()=>{
  const g=sortie('flame')
  g.enemies.push(dummy(65,575),dummy(65,480),dummy(-45,500),dummy(0,420),dummy(0,720))
  step(g,dt)
  assert.deepEqual(g.enemies.map(e=>e.hp),[40,38,38,40,40])
  const upgraded=sortie('flame',3)
  upgraded.enemies.push(dummy(0,420))
  step(upgraded,dt)
  assert.equal(upgraded.enemies[0].hp,38)
})

test('each support level increases sustained damage and empty slots add no fire',()=>{
  for (const support of ['wing','tail','laser','flame','',undefined]) {
    const damage=[undefined,1,2,3].map(level=>{
      const g=sortie(support,level)
      g.player.y=400
      const enemy={...dummy(support==='wing' ? 90 : 0,support==='tail' ? 550 : 270,'bomber'),hp:500}
      g.enemies.push(enemy)
      step(g,4.8)
      return 500-enemy.hp
    })
    const [base,a,b,c]=damage
    assert.equal(base,a)
    if (support) assert.ok(a>0 && a<b && b<c,support+' '+damage)
    else assert.deepEqual(damage,[0,0,0,0])
  }
})

test('difficulty scales the initial and repeat enemy fire intervals',()=>{
  for (const [mode,rate] of [['training',.8],['standard',1],['veteran',1.2]]) {
    const g=createGame(1200,1,fleet[0],mode)
    g.waves=[]
    const target={...dummy(300,180,'tank'),cooldown:1,volley:0}
    g.enemies.push(target)
    step(g,1/rate-.01)
    assert.equal(target.volley,0)
    step(g,.02)
    assert.equal(target.volley,1)
    step(g,2.2/rate-.03)
    assert.equal(target.volley,1)
    step(g,.04)
    assert.equal(target.volley,2)
  }
})

test('strafe rate and bomb expenditure follow the simulation clock',()=>{
  for (const hz of [10,30,60,120]) {
    const g=createGame()
    let hits=0
    for(let i=0;i<hz;i++) {
      step(g,1/hz,{bomb:i===0})
      hits+=g.events.filter(e=>e.type==='strafe').length
    }
    assert.equal(hits,8)
    assert.equal(g.spent,1)
  }
})

test('loadouts persist per plane and upgrade ranks apply to all mounts',()=>{
  const h=readHangar({mounted:['wing','wing','bad'],ranks:[1,900],paints:[1,2,-1]})
  assert.equal(equipment(h,2).support,'')
  assert.equal(equipment(h,2).livery,0)
  assert.equal(h.ranks[1],1)
  assert.ok(upgradeSupport(h,0))
  assert.equal(h.parts,40)
  assert.equal(upgradeSupport(h,0),false)
  assert.equal(equipment(readHangar(h),1).supportLevel,2)
  assert.equal(equipment(readHangar(h),1).livery,2)
})

test('rescue continues a campaign once without double payment',()=>{
  const h=readHangar()
  const g=createGame()
  Object.assign(g,{status:'lost',score:1500,time:15})
  settle(h,g)
  assert.ok(rescue(h,g))
  assert.equal(g.time,15)
  assert.equal(g.player.hp,g.player.maxHp)
  assert.equal(g.status,'playing')
  g.status='lost'
  assert.ok(!rescue(h,g))
  g.status='won'
  g.score=3000
  settle(h,g)
  assert.equal(h.parts,180)
  assert.ok(!rescue(h,{...createSurvival(600),status:'lost'}))
})

test('daily rewards and one-time assignments survive reload and never stack on retry',()=>{
  const h=readHangar()
  const today=dailyFlight(new Date(2026,0,1))
  const tomorrow=dailyFlight(new Date(2026,0,2))
  assert.notEqual(today.id,tomorrow.id)
  for (const m of missions) {
    const g=createGame(1200,m.id)
    g.score=25000
    g.kills=100
    assert.ok(sideTask(g).met)
    awardSortie(h,g,today)
    assert.equal(g.bonus,undefined)
    g.status='won'
    awardSortie(h,g,today)
    awardSortie(h,g,today)
    assert.equal(g.bonus,today.id===m.id ? 160 : 60)
    const retry={...g,bonus:undefined}
    awardSortie(readHangar(h),retry,today)
    assert.equal(retry.bonus,0)
  }
  assert.equal(h.parts,160+100+22*60)
})

test('flight restrictions do not cancel the daily reward; rescue costs the pilot star',()=>{
  for (const [id,violation] of [[5,'support'],[11,'rescue'],[14,'support'],[19,'rescue'],[22,'rescue']]) {
    const h=readHangar()
    const g=createGame(1200,id)
    g.status='won'
    g.progress=g.mission.quota
    g.breaches=g.mission.breachQuota
    g.disabled=2
    g.score=30000
    g.kills=150
    g.time=g.mission.duration+13
    assert.ok(sideTask(g).met,id+' qualified')
    if(violation==='support') g.aircraft={...g.aircraft,support:'wing'}
    else g.rescued=true
    assert.equal(sideTask(g).met,false,id+' restriction')
    assert.equal(ratings(g),violation==='rescue' ? 2 : 3)
    awardSortie(h,g,{id,day:1000})
    assert.equal(g.bonus,100)
    assert.equal(h.side[id-1],false)
  }
})

test('late campaign supplies end before the boss and repairs are rationed',()=>{
  for(const mode of ['standard','veteran']) {
    const g=createGame(1200,22,fleet[0],mode)
    g.player.hp=2
    g.pickups.push({kind:'repair',x:0,y:g.player.y})
    step(g,dt)
    assert.equal(g.player.hp,3)
    g.time=g.mission.duration+1
    g.nextDrop=g.time
    step(g,dt)
    assert.equal(g.pickups.length,0)
  }
})

test('a late interceptor can re-engage, with a pause between bursts',()=>{
  const g=createGame(1200,22)
  const e={...dummy(315,150),cooldown:0,volley:0}
  g.enemies.push(e)
  step(g,dt)
  assert.equal(e.volley,1)
  step(g,.45)
  assert.equal(e.volley,1)
  step(g,1.3)
  assert.equal(e.volley,2)
})

test('fast mouse movement cannot skip a bullet between frames',()=>{
  for(const hz of [30,60,120]) {
    const g=createGame()
    g.shots.push({x:22,y:650,vx:0,vy:0,enemy:true})
    step(g,1/hz,{mouse:true,x:240,y:650})
    assert.equal(g.player.hp,g.player.maxHp-1)
  }
})

test('armored batteries let bullets pass but can be bombed or pierced',()=>{
  for(const weapon of ['bomb','c']) {
    const g=createGame(1200,4)
    const battery={...dummy(0,330,'tank'),armored:true,D:70,hp:3}
    g.enemies=[battery]
    g.player.cooldown=5
    g.shots.push({x:0,y:330,vx:0,vy:-950})
    step(g,dt)
    assert.equal(battery.hp,3)
    assert.equal(g.shots.length,1)
    if(weapon==='c') g.shots.push({x:0,y:330,vx:0,vy:-950,weapon})
    step(g,.52,{bomb:weapon==='bomb'})
    assert.equal(g.breaches,1)
    assert.equal(g.progress,1)
  }
})

test('a strike medal requires the armored objective without blocking victory',()=>{
  for(const m of missions.filter(m=>m.objective==='strike')) {
    const g=createGame(380,m.id)
    g.status='won'
    g.progress=m.quota
    assert.equal(ratings(g),2)
    g.breaches=m.breachQuota
    assert.equal(ratings(g),3)
  }
})

test('repair and rescue do not erase late-flight requirements',()=>{
  const g=createGame(1200,19)
  g.status='won'
  g.breaches=g.mission.breachQuota
  g.progress=g.mission.quota
  assert.equal(ratings(g),3)
  g.hits=3
  assert.equal(ratings(g),2)
  g.hits=0
  g.rescued=true
  assert.equal(ratings(g),2)
})

test('late intercept medals reward disabling the weapons before the kill',()=>{
  const g=createGame(380,22)
  g.status='won'
  g.progress=g.mission.quota
  g.disabled=1
  assert.equal(ratings(g),2)
  g.disabled=2
  assert.equal(ratings(g),3)
})

test('homing rockets prefer a damageable target over a closer armored battery',()=>{
  const g=createGame(1200,8)
  g.player.cooldown=4
  const shield={...dummy(55,360,'tank'),hp:5,D:40,armored:true}
  const exposed={...dummy(-60,250,'tank'),hp:5,D:150}
  g.enemies.push(shield,exposed)
  g.shots.push({x:0,y:520,vx:0,vy:-575,weapon:'r'})
  step(g,dt)
  assert.ok(g.shots[0].vx<0)
  step(g,.65)
  assert.equal(shield.hp,5)
  assert.equal(exposed.hp,1)
})

test('the nose cannon fires on alternate volleys while paired guns keep their rate',()=>{
  const g=createGame(900,1,fleet[3])
  const bursts=[]
  for(let i=0;i<29;i++) {
    const before=g.nextId
    step(g,dt)
    if(g.events.some(e=>e.type==='fire')) bursts.push(g.shots.filter(s=>s.id>=before && s.weapon==='heavy').length)
  }
  assert.deepEqual(bursts,[1,0,1,0])
})

test('timed objectives include the exact deadline at high refresh rates',()=>{
  for(const id of [17,22]) {
    const g=createGame(1200,id)
    const frames=(g.mission.duration+g.mission.assignment.quota)*120
    for(let i=0;i<frames;i++) g.time+=1/120
    assert.equal(sideTask(g).met,true)
    g.time+=1/120
    assert.equal(sideTask(g).met,false)
  }
})

test('bomb prediction follows moving batteries through the actual detonation', async()=>{
  const {inBlastZone}=await import('./combat.mjs')
  for (const y of [82,575]) {
    const g=createGame(1280,4)
    g.nextTarget=g.mission.targets.length
    const target={...dummy(0,y,'tank'),D:400-y,armored:true}
    g.enemies.push(target)
    const prediction=inBlastZone(g,target)
    assert.equal(prediction,y===82)
    step(g,.5,{bomb:true})
    assert.equal(g.breaches,Number(prediction))
  }
})

test('a disarmed late ship alternates aimed and split salvos with room to recover',()=>{
  function salvo(mode) {
    const g=createGame(1280,19,fleet[0],mode)
    g.time=g.mission.duration
    g.nextWave=g.waves.length
    g.nextTarget=g.mission.targets.length
    g.player.cooldown=10
    step(g,dt)
    const boss=g.enemies.find(e=>e.kind==='boss')
    boss.age=4
    boss.phase=2
    for(const mount of boss.mounts) mount.hp=0
    return [0,1].map(n=>{
      boss.cooldown=0
      boss.volley=n
      g.shots=[]
      step(g,dt)
      return [g.shots.length,boss.cooldown]
    })
  }
  const [first,second]=salvo('standard')
  assert.equal(first[0],3)
  assert.equal(second[0],4)
  assert.ok(second[1]>first[1])
  assert.equal(salvo('training')[1][0],3)
})

test('each campaign route schedules its own ordered encounters outside boss time',()=>{
  for (const m of missions) {
    assert.ok(m.encounters?.length>=2,m.title)
    let last=0
    for (const [at] of m.encounters) {
      assert.ok(at>=last+6 && at<=m.duration-6,m.title)
      last=at
    }
  }
  assert.equal(new Set(missions.map(m=>JSON.stringify(m.encounters))).size,22)
  const g=createSurvival(1280,fleet[0])
  step(g,18)
  assert.equal(g.nextEncounter,0)
})

function isolatedEncounter(id,kind,mode='standard') {
  const g=createGame(1280,id,fleet[0],mode)
  g.mission={...g.mission,encounters:[[6,kind]]}
  g.time=5.99
  g.nextWave=g.waves.length
  g.nextTarget=g.mission.targets.length
  g.nextEscort=3
  g.player.cooldown=30
  step(g,dt)
  return g
}

test('warning zones are fixed, harmless before impact, and reward moving clear',()=>{
  for(const kind of ['storm','line','bracket']) {
    const hold=isolatedEncounter(11,kind)
    const evade=isolatedEncounter(11,kind)
    const lead=hold.tactic.delay
    step(hold,lead-.1)
    assert.equal(hold.hits,0)
    step(hold,.2)
    assert.equal(hold.hits,1)
    step(evade,lead+.2,{x:440,y:390,mouse:true})
    assert.equal(evade.hits,0)
    assert.equal(evade.nextEncounter,1)
  }
})

test('shooting the marked spotter interrupts fire before the deadline',()=>{
  const g=isolatedEncounter(18,'spotter')
  step(g,.7)
  const source=g.tactic.source
  g.shots.push({x:source.x,y:source.y,vx:0,vy:0,weapon:'heavy'})
  source.hp=1
  step(g,dt)
  assert.equal(g.interruptions,1)
  step(g,4)
  assert.equal(g.hits,0)
  assert.equal(g.interruptions,1)
  const failed=isolatedEncounter(18,'spotter')
  step(failed,failed.tactic.delay+.05)
  assert.equal(failed.hits,1)
})

test('training gives time to reposition and elite leaves a shorter warning',()=>{
  const lead=mode=>isolatedEncounter(19,'line',mode).tactic.delay
  assert.ok(lead('training')>lead('standard') && lead('standard')>lead('veteran'))
  assert.ok(lead('veteran')>=.85)
})

test('flank batteries vary by route and difficulty, leaving training and survival alone',()=>{
  for(const m of missions) {
    const count=mode=>createGame(1200,m.id,fleet[0],mode).mission.encounters.filter(c=>c[1]==='sweep').length
    assert.equal(count('training'),0)
    assert.ok(count('standard')>0)
    assert.ok(count('veteran')>count('standard'))
    for(const mode of ['standard','veteran']) {
      let last=0
      for(const [at] of createGame(1200,m.id,fleet[0],mode).mission.encounters) {
        assert.ok(at>=last+5 && at<=m.duration-5,m.title+' '+at)
        last=at
      }
    }
  }
  assert.deepEqual(createSurvival(1200,fleet[0]).mission.encounters,missions[0].encounters)
})

test('the valley opens gently, then introduces bursts on crossing approaches',()=>{
  for(const mode of ['training','standard','veteran']) {
    const g=createGame(1200,1,fleet[0],mode)
    g.waves=[]
    g.nextTarget=g.mission.targets.length
    g.player.cooldown=10
    const fighter={...dummy(20,128),slot:0,wing:1,centre:0,sweep:1.1,speed:158,cooldown:0,volley:0}
    g.enemies.push({...fighter})
    step(g,dt)
    assert.equal(g.shots.some(s=>s.pattern==='burst'),false)
    g.time=23
    g.nextEncounter=1
    g.enemies=[fighter]
    step(g,.4)
    assert.equal(g.shots.filter(s=>s.pattern==='burst').length,mode==='training'?0:mode==='veteran'?3:2)
  }
})

test('sweeps warn at a fixed altitude, fire physical shells and allow a climb or bomb',()=>{
  for(const id of [4,8]) {
    const g=isolatedEncounter(id,'sweep')
    const {delay,zones}=g.tactic
    assert.ok(delay>=.9)
    assert.equal(zones[0].rx,Infinity)
    step(g,delay-.04,{x:100,y:500,mouse:true})
    assert.equal(g.shots.length,0)
    step(g,.08)
    const shells=g.shots.filter(s=>s.pattern==='sweep')
    assert.equal(shells.length,id===8 ? 6 : 3)
    assert.ok(shells.every(s=>Math.abs(s.y-650)<zones[0].ry && Math.abs(s.vy)<1e-6))
    assert.equal(new Set(shells.map(s=>Math.sign(s.vx))).size,id===8 ? 2 : 1)
    step(g,1.4)
    assert.equal(g.hits,0)
    const hold=isolatedEncounter(id,'sweep')
    step(hold,delay+1.4)
    assert.equal(hold.hits,1)
    const clear=isolatedEncounter(id,'sweep')
    step(clear,delay+.02)
    step(clear,1.4,{bomb:true})
    assert.equal(clear.hits,0)
    assert.ok(!clear.shots.some(s=>s.enemy))
  }
})

test('a single horizontal key preserves altitude without an explicit vertical input',()=>{
  const g=createGame()
  step(g,.1,{axisX:1})
  assert.ok(g.player.x>0)
  assert.equal(g.player.y,650)
})

test('even at a firing edge a slow airframe can escape in the last fifth of the warning',()=>{
  for(const width of [380,1422]) for(const side of [-1,1]) {
    const g=createGame(width,19,fleet[4],'veteran')
    g.waves=[]
    g.nextTarget=g.mission.targets.length
    g.player.x=side*(width/2-47)
    g.player.y=side===1 ? 50 : 748
    g.player.cooldown=10
    g.mission={...g.mission,encounters:[[0,'sweep']]}
    step(g,dt)
    const delay=g.tactic.delay
    assert.ok(delay>=.9)
    step(g,delay*.8)
    assert.equal(g.hits,0)
    assert.equal(g.shots.length,0)
    step(g,delay*.2,{axisY:side})
    assert.equal(g.player.x,side*(width/2-47))
    assert.ok(Math.abs(g.player.y-g.tactic.zones[0].y)>33)
    assert.ok(Number.isFinite(g.player.bank))
    step(g,2)
    assert.equal(g.hits,0)
  }
})

test('crossing fighters fire spaced short bursts that a kill can interrupt',()=>{
  function formation(mode) {
    const g=createGame(1200,5,fleet[0],mode)
    g.waves=[]
    g.player.cooldown=10
    g.enemies.push({...dummy(20,128),path:'X',slot:0,wing:1,centre:0,sweep:.6,speed:158,cooldown:0,volley:0})
    step(g,.08)
    return g
  }
  for(const [mode,count] of [['training',0],['standard',2],['veteran',3]]) {
    const g=formation(mode)
    assert.equal(g.shots.length,1)
    step(g,.48,{x:-250,mouse:true})
    const rounds=g.shots.filter(s=>s.pattern==='burst')
    assert.equal(rounds.length,count)
    assert.ok(rounds.every(s=>s.weapon==='tracer' && Math.abs(s.x+(650-s.y)*s.vx/s.vy)<1e-5))
  }
  const cut=formation('veteran')
  const fighter=cut.enemies[0]
  fighter.hp=1
  cut.shots.push({x:fighter.x,y:fighter.y,vx:0,vy:0})
  step(cut,.5)
  assert.equal(cut.kills,1)
  assert.equal(cut.shots.length,1)
})

test('a bombed signal hut slows the train, a retry restores its speed',()=>{
  const g=isolatedEncounter(6,'switch')
  assert.equal(g.tactic.source.kind,'depot')
  const site=g.tactic.source
  g.player.x=site.x
  step(g,2.5)
  step(g,.55,{bomb:true})
  assert.ok(g.diverted)
  function trainX(game) {
    game.time=game.mission.duration
    game.player.cooldown=5
    step(game,dt)
    const train=game.enemies.find(e=>e.kind==='boss')
    train.age=1
    step(game,dt)
    return train.x
  }
  const retry=createGame(1280,6)
  assert.ok(trainX(g)<trainX(retry))
})

test('either airport target can be disabled, only the first one changes the sortie',()=>{
  for(const hitRight of [false,true]) {
    const g=isolatedEncounter(21,'fork')
    step(g,.95)
    const {source,other}=g.tactic
    const hit=hitRight ? other : source
    hit.hp=1
    g.shots.push({x:hit.x,y:hit.y,vx:0,vy:0})
    step(g,dt)
    assert.equal(g.sabotage,hitRight?'radio':'fuel')
    assert.equal(g.tactic,null)
    assert.equal(g.interruptions,1)
  }
})

test('the last command ship signals one lane attack per late phase',()=>{
  const g=createGame(1280,22)
  g.time=g.mission.duration
  g.nextTarget=g.mission.targets.length
  g.nextWave=g.waves.length
  g.player.cooldown=10
  step(g,dt)
  const boss=g.enemies.find(e=>e.kind==='boss')
  boss.cooldown=10
  for (const phase of [2,3]){
    boss.phase=phase
    step(g,dt)
    assert.equal(g.tactic?.kind,'line')
    step(g,2.2,{x:phase===2 ? 360 : 0,mouse:true})
    assert.equal(g.tactic,null)
  }
  assert.equal(g.hits,0)
})

test('each battery flashes once per salvo and tracers follow the real trajectories',()=>{
  for(const [kind,weapon,count] of [['fighter','tracer',1],['tank','shell',1],['fort','flak',3]]){
    const g=createGame(1200,1,fleet[0],'standard')
    g.waves=[]
    g.enemies.push({...dummy(300,180,kind),cooldown:0,volley:0})
    step(g,1/60)
    const flashes=g.events.filter(e=>e.type==='salvo')
    assert.equal(flashes.length,1)
    assert.equal(flashes[0].weapon,weapon)
    const shots=g.shots.filter(s=>s.enemy)
    assert.equal(shots.length,count)
    for(const s of shots){
      assert.equal(s.weapon,weapon)
      assert.ok(Math.abs(Math.atan2(s.vx,s.vy)-s.heading)<1e-6)
      assert.ok(Math.abs(s.x-s.vx*s.age-flashes[0].x)<1e-6)
      assert.ok(Math.abs(s.y-s.vy*s.age-flashes[0].y)<1e-6)
    }
  }
})

function bossSalvo(id,volley,width=1200,mode='standard') {
  const g=createGame(width,id,fleet[0],mode)
  g.time=g.mission.duration+3
  g.nextTarget=g.mission.targets.length
  g.waves=[]
  g.player.cooldown=20
  step(g,dt)
  const boss=g.enemies.find(e=>e.kind==='boss')
  boss.age=3
  boss.volley=volley
  boss.cooldown=0
  step(g,dt)
  return {g,boss}
}

test('marked batteries fire in sequence at the original position and leave time to escape',()=>{
  for(const id of [2,6,14,21]) {
    const {g,boss}=bossSalvo(id,id===6 ? 1 : 0)
    assert.equal(g.lock.source,boss)
    assert.equal(g.events.filter(e=>e.type==='sight').length,1)
    assert.equal(g.shots.length,0)
    const {x,y,delay}=g.lock
    assert.ok(delay>=.6)
    step(g,delay-.04,{x:300,mouse:true})
    assert.equal(g.shots.length,0)
    step(g,.08)
    assert.equal(g.shots.length,1)
    assert.equal(g.events.find(e=>e.type==='salvo').pattern,'lock')
    step(g,.26)
    assert.equal(g.shots.length,2)
    assert.equal(g.events.find(e=>e.type==='salvo').pattern,'lock')
    assert.ok(!g.events.some(e=>e.type==='sight'))
    assert.equal(g.lock,null)
    assert.ok(boss.cooldown>.35)
    for(const shot of g.shots) {
      assert.equal(shot.pattern,'lock')
      assert.ok(Math.abs(shot.x+(y-shot.y)*shot.vx/shot.vy-x)<1e-6)
    }
    boss.cooldown=10
    step(g,2)
    assert.equal(g.hits,0)
  }
})

test('breaking the second battery during a lock cancels its shot, holding still costs one hit',()=>{
  const {g,boss}=bossSalvo(17,0)
  step(g,g.lock.delay+.03)
  assert.equal(g.shots.length,1)
  const offset=g.lock.offsets[0]
  g.shots.push({x:boss.x+offset,y:boss.y,vx:0,vy:0,weapon:'heavy'})
  boss.mounts.find(m=>m.offset===offset).hp=2
  step(g,.3)
  assert.equal(g.disabled,1)
  assert.equal(g.lock,null)
  assert.equal(g.shots.length,1)
  boss.cooldown=10
  step(g,2)
  assert.equal(g.hits,1)
})

test('disabling the later gun removes its warning before either shot fires',()=>{
  const {g,boss}=bossSalvo(14,0)
  boss.mounts[1].hp=0
  step(g,dt)
  assert.deepEqual(g.lock.offsets,[boss.mounts[0].offset])
  step(g,1.1)
  assert.equal(g.shots.length,1)
})

test('paired arcs bank apart before straightening, preserving speed and a central passage',()=>{
  for(const width of [380,1200]) {
    const {g,boss}=bossSalvo(8,0,width)
    boss.cooldown=10
    assert.equal(g.shots.length,6)
    assert.equal(g.events.filter(e=>e.type==='salvo' && e.pattern==='arc').length,1)
    const center=g.events.find(e=>e.type==='salvo').x
    const left=g.shots.filter(s=>s.turn<0).at(-1)
    const right=g.shots.find(s=>s.turn>0)
    assert.equal(left.pattern,'arc')
    assert.equal(right.pattern,'arc')
    const speed=Math.hypot(right.vx,right.vy)
    const start=right.heading
    step(g,right.turnTime+.1)
    assert.ok(right.heading>start+.2)
    assert.ok(Math.abs(right.heading-Math.atan2(right.vx,right.vy))<1e-6)
    assert.ok(Math.abs(Math.hypot(right.vx,right.vy)-speed)<1e-6)
    assert.ok(left.x<center-30 && right.x>center+30)
    const heading=right.heading
    step(g,.25)
    assert.equal(right.heading,heading)
    assert.equal(g.hits,0)
  }
})

test('bombers introduce the split in flight and later bosses repeat it on their opening pass',()=>{
  const g=sortie()
  g.enemies.push({...dummy(0,175,'bomber'),cooldown:0,volley:0})
  step(g,dt)
  assert.equal(g.shots.length,2)
  assert.ok(g.shots.every(s=>s.pattern==='arc'))
  for(const id of [3,7,11,13,18,19,20,22]) {
    const {g}=bossSalvo(id,0)
    assert.ok(g.shots.some(s=>s.pattern==='arc'),String(id))
  }
})

test('later bomber volleys send a slower straight round between the two arcs',()=>{
  for (const id of [6,18,22]) {
    const g=createGame(1200,id)
    g.waves=[]
    g.enemies.push({...dummy(0,175,'bomber'),cooldown:0,volley:0})
    step(g,dt)
    const rounds=g.shots.filter(s=>s.enemy)
    const centre=rounds.filter(s=>s.pattern==='follow')
    assert.equal(centre.length,1)
    assert.ok(!centre[0].turn)
    assert.equal(centre[0].vx,0)
    const arcs=rounds.filter(s=>s.turn)
    assert.equal(arcs.length,id===6 ? 2 : 4)
    assert.ok(arcs.every(s=>Math.hypot(s.vx,s.vy)>centre[0].vy))
    assert.equal(g.events.filter(e=>e.type==='salvo').length,1)
  }
})

test('armored batteries lose an unfinished lock when bombed',()=>{
  const g=createGame(1200,5)
  g.waves=[]
  g.nextTarget=g.mission.targets.length
  const e={...dummy(90,280,'tank'),D:120,armored:true,cooldown:0,volley:0}
  g.enemies.push(e)
  step(g,dt)
  assert.equal(g.lock.source,e)
  step(g,.9,{bomb:true})
  assert.equal(g.lock,null)
  assert.equal(g.breaches,1)
  assert.ok(!g.events.some(e=>e.type==='salvo'))
})

test('every mission has a distinct score with valid route and boss parts',()=>{
  assert.equal(soundtrack.length,missions.length)
  const openings=new Set()
  for(const track of soundtrack) {
    assert.ok(track.bars.every(b=>b.length===track.ticks))
    const opening=[]
    for(const boss of [false,true]) {
      const parts=new Set()
      for(let beat=0;beat<track.ticks*32;beat++) {
        const voice=(part,pitch,gain,pan,delay,hold=0)=>{
          assert.ok([pitch,gain,pan,delay,hold].every(Number.isFinite))
          assert.ok(gain>0 && Math.abs(pan)<=1 && delay>=0 && hold>=0)
          parts.add(part)
          if (!boss && beat<track.ticks*4) opening.push([beat,part,pitch])
        }
        scoreBeat(voice,track,beat,boss ? beat : -1,30/track.bpm,0,!beat,.68,boss ? 2 : 0)
      }
      assert.ok(parts.has('strings') && parts.has('drum'))
      if(boss) assert.ok(parts.has('brass'))
    }
    openings.add(JSON.stringify(opening))
  }
  assert.equal(openings.size,missions.length)
})

test('a real hit carries one incoming direction and protected passes do not spark again',()=>{
  const g=createGame(1280)
  g.waves=[]
  for(const x of [-1,1]) {
    g.shots.push({x,y:646,enemy:true,weapon:'shell',heading:.2,vx:50,vy:244})
  }
  step(g,1/60)
  const impacts=g.events.filter(e=>e.type==='hurt')
  assert.equal(impacts.length,1)
  assert.equal(impacts[0].weapon,'shell')
  assert.equal(impacts[0].heading,.2)
})

test('surviving boss batteries can counter a direct bomb but losing a mount cancels its shot',()=>{
  for(const mode of ['training','standard','veteran']){
    const {g,boss}=bossSalvo(8,0,1200,mode)
    g.shots=[]
    g.player.x=boss.x
    g.player.y=530
    boss.cooldown=1
    step(g,.5,{bomb:true})
    assert.ok(boss.hp<boss.maxHp)
    if(mode==='training'){
      assert.equal(g.lock,null)
      continue
    }
    assert.equal(g.lock.source,boss)
    assert.equal(g.lock.offsets.length,2)
    assert.equal(g.shots.length,0)
    boss.mounts[0].hp=0
    step(g,.85,{x:300,mouse:true})
    assert.equal(g.shots.length,1)
    assert.equal(g.shots[0].pattern,'lock')
    assert.ok(boss.cooldown>0)
  }
})

test('the first ten sorties call for multiple altitude changes before the boss',()=>{
  for(let id=1;id<=10;id++){
    for(const mode of ['standard','veteran']){
      const m=createGame(1200,id,fleet[0],mode).mission
      const passes=m.encounters.filter(([,kind])=>kind==='sweep')
      assert.ok(passes.length>=(mode==='veteran' ? 4 : 2))
    }
  }
})

test('repair kits taper at the first chapter finale and throughout veteran sorties',()=>{
  for(const [mode,id,amount] of [['standard',3,2],['standard',4,1],['standard',5,1],['veteran',1,1],['training',22,2]]){
    const g=createGame(1200,id,fleet[0],mode)
    g.player.hp=1
    g.pickups.push({kind:'repair',x:0,y:g.player.y})
    step(g,dt)
    assert.equal(g.player.hp,1+amount)
  }
})

test('surviving early crossing formations can turn for a second shot after the opening burst',()=>{
  for(const mode of ['training','standard','veteran']){
    const g=createGame(1200,4,fleet[0],mode)
    g.waves=[]
    g.player.cooldown=10
    const e={...dummy(20,125),slot:0,wing:1,centre:0,path:'X',sweep:.6,speed:158,cooldown:0,volley:0}
    g.enemies.push(e)
    step(g,1)
    assert.equal(e.volley,1)
    step(g,.92)
    assert.equal(e.volley,mode==='training' ? 1 : 2)
  }
})

test('ground batteries start bracketing the player in the first chapter finale',()=>{
  for(const mode of ['standard','training']){
    const g=createGame(1200,4,fleet[0],mode)
    g.waves=[]
    g.nextTarget=g.mission.targets.length
    g.enemies.push({...dummy(180,140,'tank'),D:260,cooldown:0,volley:0})
    step(g,dt)
    assert.equal(g.shots.filter(s=>s.enemy).length,mode==='training'?1:3)
  }
})

test('the map preview covers each sector and its own finale in flight order',()=>{
  const patterns=new Set()
  const titles=new Set()
  for (const m of missions) {
    const track=soundtrack[m.id-1]
    assert.equal(track.scenes.length,m.sectors.length)
    assert.ok(track.boss.title)
    titles.add(track.boss.title)
    let time=0
    const parts=[...track.scenes,track.boss]
    for (const [i,part] of parts.entries()) {
      const span=track.ticks*60/part.bpm
      assert.equal(previewPart(track,time+span*.5),part)
      time+=span
      assert.ok(part.bpm>0)
      assert.ok(part.bars.length===2 && part.bars.every(bar=>bar.length===track.ticks && /^[1-9.-]+$/.test(bar)))
      assert.ok(part.rhythm.length===track.ticks && /^K[KST-]+$/.test(part.rhythm))
      assert.match(part.chords,/^[1-7]{4}$/)
      patterns.add(part.phrase)
      if (i<m.sectors.length) {
        const start=m.id===1 ? [0,16,35,48,63][i] : m.duration*i/m.sectors.length
        assert.equal(sectorAt(m,start+.001),i)
        if (i) assert.equal(sectorAt(m,start-.001),i-1)
      }
    }
    assert.equal(previewPart(track,time+.001),parts[0])
  }
  assert.equal(patterns.size,missions.reduce((n,m)=>n+m.sectors.length+1,0))
  assert.equal(titles.size,missions.length)
})

test('fire pressure and final phases change the arrangement without speeding up the clock',()=>{
  for(const track of soundtrack){
    function voices(part,pressure,phase) {
      const heard=[]
      const collect=(name,pitch,gain,pan,delay,duration=0)=>{
        assert.ok([pitch,gain,pan,delay,duration].every(Number.isFinite))
        heard.push(name)
      }
      for(let i=0;i<4*track.ticks;i++) scoreBeat(collect,track,i,phase?i:-1,30/part.bpm,0,i===0,pressure,phase,part)
      return heard
    }
    for(const part of track.scenes) {
      const quiet=voices(part,0,0),busy=voices(part,1,0)
      assert.ok(busy.length>quiet.length)
      assert.ok(busy.includes(part.lead))
    }
    const first=voices(track.boss,0,1),second=voices(track.boss,0,2),final=voices(track.boss,0,3)
    assert.ok(final.length>second.length && second.length>first.length)
  }
})

test('every boss has a distinct playable counterattack after half health',()=>{
  const responses=new Set()
  for(const track of soundtrack) {
    const {boss,ticks}=track
    assert.equal(boss.counter.length,2)
    for(const bar of boss.counter) {
      assert.equal(bar.length,ticks)
      assert.match(bar,/^[1-9.-]+$/)
    }
    function phrase(phase) {
      const notes=[]
      for(let i=0;i<ticks*2;i++) {
        let first=true
        scoreBeat((voice,pitch)=>{
          if(first) notes.push([i,voice,pitch])
          first=false
        },track,i,i,30/boss.bpm,0,!i,.82,phase,boss)
      }
      return notes
    }
    const reply=phrase(2)
    assert.notDeepEqual(reply,phrase(1))
    responses.add(JSON.stringify(reply))
  }
  assert.equal(responses.size,missions.length)
})

test('rapid repeat bomb strikes clear the screen but spacing them restores boss damage',()=>{
  for(const mode of ['training','standard','veteran']) {
    const {g,boss}=bossSalvo(8,0,1200,mode)
    boss.cooldown=20
    g.player.y=530
    const strike=()=>{
      const hp=boss.hp
      step(g,.5,{bomb:true})
      assert.ok(!g.shots.some(s=>s.enemy))
      return hp-boss.hp
    }
    const full=mode==='training' ? 48 : 20
    assert.equal(strike(),full)
    assert.equal(strike(),mode==='training' ? full : 6)
    step(g,2)
    assert.equal(strike(),full)
  }
})

test('a surface boss signals one flank pass at half health outside training',()=>{
  for(const mode of ['training','standard','veteran']) {
    const {g,boss}=bossSalvo(8,0,1200,mode)
    boss.hp=Math.floor(boss.maxHp/2)
    boss.phase=2
    boss.cooldown=.1
    step(g,dt)
    if(mode==='training') {
      assert.equal(g.tactic,null)
      continue
    }
    assert.equal(g.tactic.kind,'sweep')
    step(g,g.tactic.delay+.05,{y:500,mouse:true})
    assert.ok(boss.cooldown>0)
    assert.equal(g.events.filter(e=>e.pattern==='sweep').length,2)
    step(g,.5)
    assert.equal(g.tactic,null)
  }
})

test('a missed bomb limit says so while flying and after a rescue',()=>{
  for(const id of [2,8,20]) {
    const g=createGame(1422,id)
    g.spent=1
    assert.equal(sideTask(g).met,true)
    g.spent=2
    for(const rescued of [false,true]) {
      g.rescued=rescued
      assert.equal(sideTask(g).met,false)
      assert.match(sideTask(g).text,/已投弹 2 次.*超限/)
    }
  }
})

test('paired rockets split lethal shots but concentrate fire against a bomber',()=>{
  for (const side of [-1,1]) for (const hp of [3,12]) {
    const g=sortie()
    g.player.weapon='r'
    g.player.power=.5
    const near={...dummy(100*side,340,hp===3 ? 'fighter' : 'bomber'),hp}
    const far={...dummy(-100*side,175),hp:3}
    g.enemies.push(near,far)
    step(g,1)
    assert.deepEqual([near.hp,far.hp],hp===3 ? [0,0] : [4,3])
  }
})

test('tail rounds reacquire a rear aircraft when a preceding round kills their target',()=>{
  const g=sortie('tail',2)
  g.player.y=250
  const near={...dummy(0,516),hp:2}
  const rear=dummy(15,610)
  const tank=dummy(0,550,'tank')
  const front=dummy(0,195)
  g.enemies.push(near,rear,tank,front)
  step(g,.58)
  assert.deepEqual([near.hp,rear.hp,tank.hp,front.hp],[0,38,40,40])
})

test('rockets keep the better intercept when the other launcher needs a steep turn',()=>{
  const g=sortie()
  g.player.weapon='r'
  g.player.power=.5
  const near={...dummy(175,340),hp:3}
  g.enemies.push(near,{...dummy(-300,175),hp:3})
  step(g,1)
  assert.equal(near.hp,0)
})

test('exact seconds in victory records and timed assignments agree at different frame rates',()=>{
  for (const hz of [60,75,120,144]) {
    const g=createGame(1200,22)
    const limit=g.mission.duration+g.mission.assignment.quota
    for (let i=0;i<hz*limit;i++) g.time+=1/hz
    g.status='won'
    const records={}
    recordVictory(records,g)
    assert.equal(sideTask(g).met,true)
    assert.equal(records[22].seconds,limit)
    g.time+=1/hz
    const late={}
    recordVictory(late,g)
    assert.equal(sideTask(g).met,false)
    assert.equal(late[22].seconds,limit+1)
  }
})

test('daily loan rotates four supports without spending parts or overwriting the loadout',()=>{
  const h=readHangar()
  h.mounted[0]='laser'
  const before=structuredClone(h)
  const ids=new Set()
  for (let day=100;day<104;day++) {
    const plane=trialEquipment(h,day)
    assert.equal(plane.supportLevel,3)
    ids.add(plane.support)
    assert.equal(createGame(1280,1,plane).support.weapon,plane.support)
  }
  assert.equal(ids.size,4)
  assert.deepEqual(h,before)
  assert.equal(equipment(h).support,'laser')
})

test('an armored battery waits through the next sweep before locking again',()=>{
  for(const mode of ['standard','veteran']){
    const g=createGame(1280,10,fleet[0],mode)
    g.waves=[]
    g.nextTarget=g.mission.targets.length
    g.mission={...g.mission,encounters:[[.5,'sweep']]}
    g.player.cooldown=10
    const gun={...dummy(310,80,'tank'),D:320,armored:true,cooldown:0,volley:0}
    g.enemies=[gun]
    step(g,.4)
    assert.equal(g.lock,null)
    step(g,.2)
    assert.equal(g.tactic.kind,'sweep')
    step(g,g.tactic.delay)
    assert.equal(g.lock,null)
    assert.equal(gun.volley,0)
    step(g,.4)
    assert.equal(g.lock?.source,gun)
  }
})

test('half-health air bosses mark a lane that can be dodged or cancelled by removing the last gun',()=>{
  for(const id of [1,3,11,18,20]) for(const mode of ['standard','veteran']){
    for(const action of ['hold','move','disarm']){
      const {g,boss}=bossSalvo(id,0,1280,mode)
      g.shots=[]
      boss.mounts[0].hp=0
      boss.phase=2
      step(g,dt)
      assert.equal(g.tactic?.kind,'line')
      const delay=g.tactic.delay
      assert.ok(delay>.9)
      if(action==='disarm') boss.mounts[1].hp=0
      step(g,delay-.04,{axisX:action==='move'?1:0})
      assert.equal(g.hits,0)
      step(g,.08)
      assert.equal(g.hits,action==='hold'?1:0)
      assert.equal(g.interruptions,action==='disarm'?1:0)
    }
    const {g,boss}=bossSalvo(id,0,1280,'training')
    boss.phase=2
    step(g,dt)
    assert.equal(g.tactic,null)
  }
})

test('each sortie has its own low string pulse and reserves rolls for combat',()=>{
  const pulses=new Set()
  for(const track of soundtrack) {
    const {ticks,pulse}=track
    assert.equal(pulse.length,ticks)
    assert.match(pulse,/^1[125-]+$/)
    pulses.add(pulse)
    for(const part of track.preview) {
      const boss=part===track.boss
      function count(pressure,phase) {
        let rolls=0,answers=0
        const step=30/part.bpm
        for(let i=0;i<ticks*4;i++) scoreBeat((instrument,pitch,level,pan,delay)=>{
          if(instrument==='roll') rolls++
          if(instrument==='spiccato' && delay>=step*.49) answers++
        },track,i,boss?i:-1,step,0,i===0,pressure,phase,part)
        return {rolls,answers}
      }
      const calm=count(0,boss?1:0), combat=count(1,boss?2:0)
      if(!boss) assert.equal(calm.rolls,0)
      assert.ok(combat.rolls>calm.rolls)
      assert.ok(combat.answers>calm.answers)
    }
  }
  assert.equal(pulses.size,missions.length)
})

function specialSortie(id,mode='standard') {
  const g=createGame(1400,id,fleet[0],mode)
  g.player.cooldown=90
  g.player.invuln=90
  const type=id===2 ? 'rotor' : id===3 ? 'leader' : 'launcher'
  for(let i=0;i<20*60;i++){
    step(g,dt)
    const e=g.enemies.find(enemy=>enemy.variant===type)
    if(!e) continue
    g.enemies=g.enemies.filter(enemy=>enemy.variant)
    g.shots=[]
    g.waves=[]
    g.nextTarget=g.mission.targets.length
    return {g,e}
  }
  assert.fail('Missing '+type)
}

test('the rotor hovers and only intact side guns fire, without granting a boss medal',()=>{
  const {g,e}=specialSortie(2)
  step(g,1.6)
  g.shots.push({x:e.x-34,y:e.y,vx:0,vy:0,weapon:'c'})
  step(g,.2)
  const height=e.y
  assert.ok(e.hovering)
  assert.match(tacticLabel(g),/旋翼机/)
  step(g,.3)
  assert.deepEqual(e.pods.map(p=>p.hp),[0,3])
  assert.equal(e.y,height)
  assert.equal(g.disabled,0)
  assert.equal(g.shots.filter(s=>s.enemy).length,1)
  assert.ok(g.events.some(event=>event.type==='salvo' && event.x>e.x))
  step(g,2.4)
  assert.ok(!e.hovering && e.y>height)
})

test('wingmen cross if intact and abandon a pending burst after the leader falls',()=>{
  const {g,e}=specialSortie(3)
  const wings=g.enemies.filter(enemy=>enemy.variant==='wingman')
  assert.equal(wings.length,2)
  assert.ok(wings[0].x<wings[1].x)
  step(g,2.6)
  assert.match(tacticLabel(g),/领机/)
  assert.ok(wings[0].x>wings[1].x)
  for (const wing of wings) wing.burst={x:0,y:650,next:g.time+.1,left:2}
  g.shots=[{x:e.x,y:e.y,vx:0,vy:0,weapon:'r'}]
  step(g,.35)
  assert.equal(e.hp,0)
  assert.ok(wings.every(wing=>wing.broken && !wing.burst))
  assert.ok(!g.shots.some(s=>s.enemy))
  const {g:carrier}=bossSalvo(16,1)
  const patrol=carrier.enemies.filter(a=>a.launched)
  assert.deepEqual(patrol.map(a=>a.variant),['leader','wingman'])
  assert.match(tacticLabel(carrier),/母舰护卫/)
  const [lead,wing]=patrol
  step(carrier,.58) // Wait until the patrol clears the flight deck.
  carrier.shots.push({x:lead.x,y:lead.y,vx:0,vy:0,weapon:'r'})
  step(carrier,dt)
  assert.ok(wing.broken && Number.isFinite(wing.angle))
  assert.doesNotMatch(tacticLabel(carrier),/母舰护卫/)
})

test('launchers park before locking, can be bombed, and launch an interceptable missile',()=>{
  const delays=[]
  for(const mode of ['training','standard','veteran']){
    const {g,e}=specialSortie(6,mode)
    const start=e.x
    step(g,1.7)
    assert.ok(start>e.x && e.deploy<1)
    assert.ok(!g.lock)
    step(g,.55)
    assert.equal(e.x,e.stopX)
    assert.equal(e.deploy,1)
    assert.equal(g.lock.source,e)
    assert.match(tacticLabel(g),/导弹锁定/)
    delays.push(g.lock.delay)
    if(mode==='training'){
      g.bombs.push({x:e.x,y:e.y,vy:0,life:dt})
      step(g,1.5)
      assert.equal(e.hp,0)
      assert.ok(!g.lock && !e.fired)
      continue
    }
    step(g,g.lock.delay)
    const missile=g.shots.find(s=>s.pattern==='missile')
    assert.ok(missile && e.fired)
    const score=g.score
    g.shots.push({x:missile.x,y:missile.y+11,vx:0,vy:-950})
    step(g,dt)
    assert.ok(!g.shots.includes(missile))
    assert.equal(g.score,score+100)
    assert.ok(g.events.some(event=>event.kind==='missile'))
  }
  assert.ok(delays[0]>delays[1] && delays[1]>delays[2])
})

test('every scheduled special unit replaces a compatible wave or ground target',()=>{
  assert.equal(specialUnits[1],undefined)
  for (const {id} of missions.slice(1)) {
    const {mission,waves}=createGame(1400,id)
    const {rotor,leader,launcher}=specialUnits[id]
    assert.ok(rotor!=null || leader!=null || launcher!=null)
    if (rotor!=null) assert.equal(waves[rotor][5],'B')
    if (leader!=null) {
      assert.equal(waves[leader][5],'X')
      assert.equal(waves[leader][2],3)
    }
    if (launcher!=null) {
      const trucks=mission.targets.filter(([d,,kind,armored])=>d===launcher && kind==='tank' && !armored)
      assert.equal(trucks.length,1)
    }
  }
})

test('reused enemy meshes restore damaged gun pods, raised launch rails and spent missiles',()=>{
  const rotor=makeModel('rotor').clone(true)
  animateEnemyModel(rotor,{pods:[{hp:0},{hp:3}]},1)
  assert.ok(!rotor.leftPod.visible && rotor.rightPod.visible)
  const bearing=rotor.hub.rotation.y
  animateEnemyModel(rotor,{pods:[{hp:3},{hp:3}]},2)
  assert.ok(rotor.leftPod.visible && rotor.rightPod.visible)
  assert.notEqual(rotor.hub.rotation.y,bearing)
  const truck=makeModel('launcher').clone(true)
  animateEnemyModel(truck,{deploy:1,fired:true},1)
  assert.ok(truck.rack.rotation.x<0 && !truck.missile.visible)
  animateEnemyModel(truck,{deploy:0},2)
  assert.equal(Math.abs(truck.rack.rotation.x),0)
  assert.ok(truck.missile.visible)
})

test('new boss meshes have finite geometry, independent hardpoints and reversible damage',()=>{
  for (const [kind,span] of [['disc',102],['airship',122],['mech',108]]) {
    const boss=makeModel(kind)
    const clone=boss.clone(true)
    let meshes=0
    clone.traverse(node=>{
      if (!node.isMesh) return
      meshes++
      const {index,attributes:{position,normal,color}}=node.geometry
      assert.ok(index.array.every(i=>i<position.count))
      for (const a of [position,normal,color]) {
        assert.equal(a.count,position.count)
        assert.ok(a.array.every(Number.isFinite))
      }
    })
    assert.ok(meshes<=9)
    const enemy={phase:1,pulseSide:-1,mounts:[{hp:16},{hp:16}]}
    const left=clone.getObjectByName('leftBattery')
    const right=clone.getObjectByName('rightBattery')
    assert.equal(left.position.x,-span)
    assert.equal(right.position.x,span)
    animateBossModel(clone,enemy,0)
    enemy.phase=3
    enemy.mounts[0].hp=0
    animateBossModel(clone,enemy,2)
    assert.ok(!left.visible && right.visible && boss.getObjectByName('leftBattery').visible)
    if (kind==='mech') assert.ok(!clone.getObjectByName('breastplate').visible)
    enemy.phase=1
    enemy.mounts[0].hp=16
    animateBossModel(clone,enemy,0)
    assert.ok(left.visible && right.visible)
    if (kind==='mech') assert.ok(clone.getObjectByName('breastplate').visible)
  }
})

test('all bosses have playable instrumental replies and a distinct counterattack drum line',()=>{
  const replies=new Set()
  for(const track of soundtrack) {
    const {boss,ticks}=track
    assert.equal(boss.answers.length,2)
    for(const answer of boss.answers) {
      assert.match(answer,/^[1-9.-]+$/)
      assert.equal(answer.length,ticks)
    }
    assert.notEqual(boss.answers[0],boss.answers[1])
    assert.match(boss.drive,/^K[KST-]+$/)
    assert.equal(boss.drive.length,ticks)
    assert.notEqual(boss.drive,boss.rhythm)
    replies.add(boss.answers.join(' '))
    for(const phase of [1,2]) {
      let heard=0
      for(let beat=0;beat<2*ticks;beat++) {
        scoreBeat(voice=>{
          if (voice===boss.instrument) heard++
        },track,beat,beat,30/boss.bpm,0,!beat,.5,phase,boss)
      }
      assert.ok(heard>0)
    }
  }
  assert.equal(replies.size,22)
})

test('new bosses use distinct timbres and the mech has its own third-phase melody',()=>{
  const signature=[17,19,21].map(index=>soundtrack[index].boss.instrument)
  assert.deepEqual(signature,['glass','lowBrass','anvil'])
  const track=soundtrack[21]
  const {boss,ticks}=track
  assert.equal(boss.coda.length,2)
  assert.notDeepEqual(boss.coda,boss.counter)
  for(const [i,bar] of boss.coda.entries()) {
    assert.equal(bar.length,ticks)
    for(let j=0;j<ticks;j++) {
      if(!/[1-9]/.test(bar[j])) continue
      const beat=i*ticks+j
      const notes=[]
      scoreBeat((name,pitch)=>notes.push([name,pitch]),track,beat,beat,30/boss.bpm,0,!beat,.5,3,boss)
      assert.deepEqual(notes[0],['brass',boss.note(Number(bar[j]))])
    }
  }
})

test('the campaign has 22 distinct three-volley patterns independent of boss health and cadence',()=>{
  const patterns=new Set()
  for (const m of missions) {
    const pattern=[]
    for (let n=0;n<3;n++) {
      const {g,boss}=bossSalvo(m.id,n)
      const salvos=g.events.filter(s=>s.type==='salvo').map(s=>[
        Math.round(s.x-boss.x),s.pattern,Math.round(s.heading*100)
      ])
      pattern.push([g.lock?.offsets,salvos,g.shots.length,g.enemies.filter(e=>e.launched).length])
      assert.ok(g.lock || g.shots.length>0,m.title)
    }
    patterns.add(JSON.stringify(pattern))
  }
  assert.equal(patterns.size,22)
})

test('the scout alternates nodes and cannot fire the arcs of a destroyed node',()=>{
  const {g,boss}=bossSalvo(18,0)
  assert.equal(boss.bossType,'disc')
  assert.ok(g.events.some(e=>e.pattern==='arc' && e.x<boss.x))
  assert.equal(boss.pulseSide,1)
  boss.mounts[1].hp=0
  boss.cooldown=0
  step(g,dt)
  assert.equal(boss.pulseSide,-1)
  assert.ok(g.events.some(e=>e.type==='salvo' && e.x===boss.x))
  assert.ok(!g.events.some(e=>e.pattern==='arc'))
  boss.cooldown=0
  step(g,dt)
  assert.ok(g.events.some(e=>e.pattern==='arc' && e.x<boss.x))
})

test('airship engine damage causes gradual drift and cancels the missile on the damaged side',()=>{
  for (const side of [-1,1]) {
    const {g,boss}=bossSalvo(20,0)
    const mount=boss.mounts[side===1 ? 1 : 0]
    const start=boss.x
    mount.hp=2
    g.shots=[{x:boss.x+mount.offset,y:boss.y,vx:0,vy:0,weapon:'heavy'}]
    step(g,dt)
    assert.equal(mount.hp,0)
    assert.ok(Math.abs(boss.x-start)<4)
    assert.equal(boss.list,side)
    boss.cooldown=0
    step(g,dt)
    const missiles=g.shots.filter(s=>s.pattern==='missile')
    assert.equal(missiles.length,1)
    assert.ok((missiles[0].x-boss.x)*side<0)
    step(g,1.8)
    assert.ok(boss.x*side>0)
  }
})

test('mech arm locks are interruptible and the exposed core changes fire in the final phase',()=>{
  const {g,boss}=bossSalvo(22,1)
  assert.equal(boss.bossType,'mech')
  assert.deepEqual(g.lock.offsets,[-108,108])
  for(const m of boss.mounts) m.hp=0
  step(g,dt)
  assert.equal(g.lock,null)
  const counts=[]
  for (const phase of [2,3]) {
    g.lastStrikePhase=boss.phase=phase
    boss.volley=2
    boss.cooldown=0
    g.shots=[]
    step(g,dt)
    assert.ok(g.events.every(e=>e.type!=='salvo' || e.x===boss.x))
    counts.push(g.shots.length)
  }
  assert.ok(counts[1]>counts[0] && counts[0]>0)
})

test('late batteries survive initial fire with visible health and matching telegraphs',()=>{
  for (const id of [18,20,22]) {
    let previous=0
    for (const mode of ['training','standard','veteran']) {
      const {boss,g}=bossSalvo(id,0,1400,mode)
      const mount=boss.mounts[0]
      assert.equal(mount.maxHp,mount.hp)
      assert.ok(mount.hp>previous)
      previous=mount.hp
      boss.age=6
      boss.cooldown=.2
      if (id===18) assert.match(tacticLabel(g),/右侧节点/)
      if (id===20) assert.match(tacticLabel(g),/导弹/)
      if (id===22) {
        boss.phase=3
        assert.match(tacticLabel(g),/核心/)
      }
    }
  }
})

test('dense formations share the full-size fighter silhouette at less than 55 percent of the triangle count',()=>{
  function measure(kind) {
    const parts=[]
    let triangles=0
    makeModel(kind).traverse(p=>{
      if (!p.isMesh) return
      const {geometry}=p
      geometry.computeBoundingBox()
      triangles+=geometry.index.count/3
      parts.push([p.name,geometry.boundingBox.min.x,geometry.boundingBox.max.x])
    })
    return {parts,triangles}
  }
  const full=measure('fighter'), light=measure('formation')
  assert.ok(light.triangles<full.triangles*.55)
  for(const [i,[name,left,right]] of full.parts.entries()) {
    const part=light.parts[i]
    assert.equal(name,part[0])
    assert.ok(Math.abs(left-part[1])<1 && Math.abs(right-part[2])<1)
  }
})

test('each route has room for a second warning and veteran adds distinct crossfire',()=>{
  for (const m of missions) {
    const counts=[]
    for (const mode of ['training','standard','veteran']) {
      const routes=createGame(1280,m.id,fleet[0],mode).mission.encounters
      const pairs=routes.filter(c=>c[2])
      counts.push(pairs.length)
      for (const [at,kind,reply] of pairs) {
        assert.ok(['line','sweep','bracket','storm'].includes(reply))
        assert.ok(!['cache','switch','fork'].includes(kind))
        const g=createGame(1280,m.id,fleet[0],mode)
        g.waves=[]
        g.nextTarget=g.mission.targets.length
        g.nextEscort=3
        g.nextEncounter=routes.findIndex(c=>c[0]===at)
        g.player.cooldown=10
        g.time=at
        step(g,dt)
        assert.equal(g.tactic.kind,kind)
        assert.match(tacticLabel(g),/连击/)
        step(g,g.tactic.delay+.36)
        assert.equal(g.tactic.kind,reply)
        assert.ok(g.tactic.delay>=.9)
        const next=routes[g.nextEncounter]?.[0] ?? m.duration
        assert.ok(g.time+g.tactic.delay+.31<next,m.title+' '+at)
      }
    }
    assert.ok(counts[0]===0 && counts[1]>0 && counts[2]>counts[1],m.title)
  }
})

test('cutting the relay cancels the flank response, otherwise the new run marks a fixed altitude',()=>{
  for (const action of ['intercept','climb','hold']) {
    const g=createGame(1280,2)
    g.waves=[]
    g.nextTarget=g.mission.targets.length
    g.nextEscort=3
    g.nextEncounter=g.mission.encounters.findIndex(([at])=>at===21)
    g.player.cooldown=10
    g.time=21
    step(g,dt)
    const t=g.tactic
    if (action==='intercept') t.source.hp=0
    step(g,t.delay+.36,{y:560,mouse:true})
    if (action==='intercept') {
      assert.equal(g.tactic,null)
      assert.equal(g.interruptions,1)
    } else {
      assert.equal(g.tactic.kind,'sweep')
      assert.ok(Math.abs(g.tactic.zones[0].y-560)<1)
    }
    step(g,2.7,{y:action==='climb'?450:560,mouse:true})
    assert.equal(g.hits,action==='hold'?1:0)
  }
})

test('veteran late sectors build from covering bursts to full crossfire',()=>{
  function burst(id,slot,sector) {
    const g=createGame(1280,id,fleet[0],'veteran')
    g.nextWave=g.waves.length
    g.nextTarget=g.mission.targets.length
    g.nextEncounter=g.mission.encounters.length
    g.player.cooldown=10
    g.time=g.mission.duration*(sector+.5)/g.mission.sectors.length
    const fighter={...dummy(20,128),path:'X',slot,wing:1,centre:0,sweep:.6,speed:158,cooldown:0,volley:0}
    g.enemies.push(fighter)
    step(g,dt)
    return {remaining:fighter.burst.left,cadence:g.cadence}
  }
  for (let id=15;id<=22;id++) {
    const opening=burst(id,1,0)
    const later=burst(id,1,1)
    assert.equal(opening.remaining,1)
    assert.equal(burst(id,0,0).remaining,2)
    assert.equal(later.remaining,2)
    assert.ok(opening.cadence<later.cadence)
  }
  assert.equal(burst(14,1,0).remaining,2)
})

test('supporting guns yield fire throughout a linked warning and resume when clear',()=>{
  for (const mode of ['standard','veteran']) {
    const g=createGame(1280,14,fleet[0],mode)
    g.nextWave=g.waves.length
    g.nextTarget=g.mission.targets.length
    g.nextEncounter=g.mission.encounters.findIndex(([at])=>at===16)
    g.time=16
    g.player.cooldown=10
    step(g,dt)
    const gun={...dummy(310,80,'tank'),D:g.distance+320,cooldown:0,volley:0}
    g.enemies.push(gun)
    for(let i=0;i<(mode==='standard'?8:10);i++) {
      g.shots.push({x:400,y:330,vx:0,vy:0,enemy:true})
    }
    step(g,g.tactic.delay+.4,{x:180,mouse:true})
    assert.equal(g.tactic.follow,true)
    assert.equal(gun.volley,0)
    step(g,.48)
    assert.equal(gun.volley,0)
    g.shots=[]
    step(g,.41)
    assert.equal(gun.volley,1)
  }
})

test('every campaign route briefs a tactical reward without changing training or survival',()=>{
  for (const m of missions) {
    for (const mode of ['standard','veteran']) {
      const g=createGame(1280,m.id,fleet[0],mode)
      assert.ok(tacticLabel(g),m.code)
      g.tactic={kind:'line'}
      assert.match(tacticLabel(g),/炮击/)
    }
    assert.equal(tacticLabel(createGame(1280,m.id,fleet[0],'training')),'')
  }
  assert.equal(tacticLabel(createSurvival(1280,fleet[0])),'')
})

test('an interception milestone silences formation fire without erasing incoming rounds',()=>{
  for (const mode of ['standard','veteran','training']) {
    const g=createGame(1280,22,fleet[0],mode)
    g.player.cooldown=5
    g.progress=8
    const wing={...dummy(220,100),slot:1,centre:0,sweep:.6,speed:158,wing:1,cooldown:.1,volley:0}
    g.enemies.push({...dummy(0,130),hp:1},wing)
    g.shots.push({x:0,y:130,vx:0,vy:0},{x:300,y:220,vx:0,vy:170,enemy:true})
    step(g,.22)
    assert.equal(g.progress,9)
    assert.equal(wing.volley,mode==='training'?1:0)
    assert.ok(g.shots.some(s=>s.enemy && s.x===300))
    step(g,2.2)
    assert.ok(wing.volley>0)
  }
})

test('milestones and earned support remain visible alongside priority radio warnings',()=>{
  const g=createGame(1422,14)
  g.progress=17
  assert.equal(objectiveStatus(g),'再击落 1 架压制')
  g.progress++
  g.jammedUntil=2
  g.lock={source:{variant:'launcher'}}
  assert.match(tacticLabel(g),/导弹锁定/)
  assert.equal(objectiveStatus(g),'编队停火 2 秒')
  g.time=1.4
  assert.equal(objectiveStatus(g),'编队停火 1 秒')
  g.time=2
  assert.equal(objectiveStatus(g),'再击落 9 架压制')
  g.bossSpawned=true
  assert.equal(objectiveStatus(g),'')
  assert.equal(objectiveStatus(createSurvival(1422)),'')
  assert.equal(objectiveStatus(createGame(1422,14,fleet[0],'training')),'')
})

test('a destroyed armored post does not shorten a relay blackout',()=>{
  for (const initial of [0,4]) {
    const g=createGame(1280,8)
    g.suppressedUntil=initial
    g.enemies.push({...dummy(0,300,'boat'),hp:1,D:100,armored:true})
    g.shots.push({x:0,y:300,vx:0,vy:0,weapon:'c'})
    step(g,dt)
    assert.equal(g.breaches,1)
    assert.equal(g.suppressedUntil,Math.max(initial,g.time+2))
    assert.match(objectiveStatus(g),/^舰炮停火/)
  }
})

test('each surviving escort buys time before the opening salvo, with no durability change',()=>{
  function opening(mode,saved) {
    const g=createGame(1280,20,fleet[0],mode)
    g.progress=saved
    g.nextEscort=3
    g.time=g.mission.duration
    step(g,dt)
    return g.enemies.find(e=>e.mounts)
  }
  for (const mode of ['standard','veteran','training']) {
    const none=opening(mode,0),one=opening(mode,1),three=opening(mode,3)
    assert.equal(three.hp,none.hp)
    if(mode==='training')assert.equal(three.cooldown,none.cooldown)
    else assert.ok(none.cooldown<one.cooldown && one.cooldown<three.cooldown)
  }
})

test('salvage earns a single replacement on the first boss bomb, never on the approach',()=>{
  const g=createGame(1280,13)
  g.progress=g.mission.quota-1
  g.pickups.push({kind:'repair',x:0,y:g.player.y})
  step(g,dt)
  const stock=g.player.bombs
  assert.match(objectiveStatus(g),/备用弹/)
  step(g,.5,{bomb:true})
  assert.equal(g.player.bombs,stock-1)
  g.time=g.mission.duration
  step(g,.5,{bomb:true})
  assert.equal(objectiveStatus(g),'')
  assert.equal(g.player.bombs,stock-1)
  step(g,dt,{bomb:true})
  assert.equal(g.player.bombs,stock-2)
  assert.equal(g.spent,3)
})

test('salvage can supply an empty bomb rack at the boss but cannot refund twice',()=>{
  for (const mode of ['standard','veteran','training']) {
    const g=createGame(1280,21,fleet[0],mode)
    g.progress=g.mission.quota-1
    g.player.bombs=0
    g.pickups.push({kind:'repair',x:0,y:g.player.y})
    step(g,dt)
    g.time=g.mission.duration
    step(g,dt)
    assert.equal(g.player.bombs,mode==='training'?0:1)
    step(g,dt,{bomb:true})
    assert.equal(g.player.bombs,0)
  }
})

test('a custom sortie can shorten the approach without changing the campaign route',()=>{
  const route={...missions[7],duration:12,targets:missions[7].targets.slice(0,1)}
  const sortie=createGame(1280,8,fleet[0],'standard',route)
  assert.equal(sortie.mission.duration,12)
  assert.equal(sortie.mission.targets.length,1)
  assert.ok(sortie.waves.length<createGame(1280,8).waves.length)
})

test('submarines replace one unarmored boat per selected route outside training',()=>{
  for (const id of [8,10,13,19]) {
    const D=specialUnits[id].submarine
    const sites=missions[id-1].targets.filter(([d,,kind,armored])=>d===D && kind==='boat' && !armored)
    assert.equal(sites.length,1)
    for (const mode of ['standard','veteran','training']) {
      const g=createGame(380,id,fleet[0],mode)
      g.time=(D-400)/95
      step(g,dt)
      const boats=g.enemies.filter(e=>e.D===D)
      assert.equal(boats.length,1)
      assert.equal(boats[0].kind,'boat')
      assert.equal(boats[0].x,sites[0][1])
      assert.equal(boats[0].variant,mode==='training' ? undefined : 'submarine')
    }
  }
})

function submarineSortie() {
  const g=createGame(1280,8)
  g.waves=[]
  g.player.cooldown=20
  g.player.invuln=20
  step(g,4)
  const e=g.enemies.find(enemy=>enemy.variant==='submarine')
  assert.ok(e)
  g.nextTarget=g.mission.targets.length
  return {g,e}
}

test('submarines warn before diving, hold fire underwater and resume on surfacing',()=>{
  const {g,e}=submarineSortie()
  step(g,1.7)
  assert.ok(e.diving && e.dive===0 && e.volley>0)
  g.shots.push({x:e.x,y:e.y,vx:0,vy:0})
  step(g,dt)
  assert.equal(e.hp,e.maxHp-1)
  step(g,.8)
  assert.ok(e.dive>0 && e.dive<.7)
  const fired=e.volley
  e.cooldown=0
  step(g,1.4)
  assert.ok(!e.diving && e.dive>0 && e.dive<.7)
  assert.equal(e.volley,fired)
  step(g,.4)
  assert.equal(e.dive,0)
  assert.ok(e.volley>fired)
})

test('submerged boats evade gunfire but a depth charge still counts as one ship',()=>{
  const {g,e}=submarineSortie()
  step(g,3)
  assert.equal(e.dive,1)
  for (const weapon of [undefined,'c','r','wing']) g.shots.push({x:e.x,y:e.y,vx:0,vy:-950,weapon})
  step(g,dt)
  assert.equal(e.hp,e.maxHp)
  assert.equal(g.shots.filter(s=>!s.enemy).length,4)
  step(g,.5,{bomb:true})
  assert.equal(e.dive,1)
  assert.equal(e.hp,0)
  assert.equal(g.progress,1)
  assert.equal(g.breaches,0)
  assert.equal(g.score,250)
})

test('a short valley side mission keeps its own encounters and trims later waves',()=>{
  const route={...missions[0],duration:18,side:true,encounters:[[6,'relay']]}
  const g=createGame(1280,1,fleet[0],'veteran',route)
  assert.deepEqual(g.mission.encounters,[[6,'relay']])
  assert.deepEqual(g.waves.map(([time])=>time),[.4,4,8])
  assert.equal(createGame().waves.at(-1)[0],74)
})

test('tank chassis follows its apron while the cloned turret tracks independently',()=>{
  const model=makeModel('tank').clone(true)
  const g=createGame(1400)
  g.waves=[]
  g.player.cooldown=g.player.invuln=60
  g.time=(950-480)/95
  step(g,dt)
  const tank=g.enemies.find(e=>e.D===950)
  const start=tank.x, heading=tank.angle
  step(g,.9)
  assert.ok(tank.x>start && tank.driveSpeed>0 && !tank.volley)
  step(g,1.5)
  assert.equal(tank.driveSpeed,0)
  assert.ok(tank.volley>0)
  const parked=tank.x
  animateEnemyModel(model,tank,g.time)
  const turret=model.getObjectByName('turret')
  assert.ok(Math.abs(turret.rotation.y+heading-Math.atan2(g.player.x-tank.x,g.player.y-tank.y))<1e-6)
  const prior=turret.rotation.y
  step(g,.3,{x:-460,y:610,mouse:true})
  animateEnemyModel(model,tank,g.time)
  assert.equal(tank.angle,heading)
  assert.equal(tank.x,parked)
  assert.notEqual(turret.rotation.y,prior)
  step(g,.8)
  assert.ok(tank.driveSpeed>0 && tank.x>parked)
  assert.equal(tank.D,950)
  const depot=g.enemies.find(e=>e.D===1120)
  assert.equal(depot.x,-160)
  assert.equal(depot.y,400+g.distance-1120)
})

test('patrol boats advance through the channel separately from camera travel',()=>{
  const g=createGame(1400,7)
  g.waves=[]
  g.player.cooldown=g.player.invuln=60
  g.time=(934-480)/95
  step(g,dt)
  const boat=g.enemies.find(e=>e.D===934)
  const x=boat.x,y=boat.y-g.distance
  step(g,3)
  assert.ok(boat.x<x && boat.driveSpeed>0 && boat.y-g.distance>y+15)
  assert.equal(boat.D,934)
  assert.ok(Math.abs(Math.tan(boat.angle)-(boat.x-x)*Math.cos(Math.PI/6)/(boat.y-g.distance-y))<1e-6)
})
