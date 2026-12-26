import assert from 'node:assert/strict'
import test from 'node:test'
import {flightDelta} from '../nativeRules/combat.mjs'
import {load,start,tick,save,pauseReport} from '../rules.mjs'

test('Pause reads the current live clock, task and survival wave without advancing the game',()=>{
  for(const route of [0,2]){
    load('{"mode":1}')
    start(1,route,800*16/9)
    for(let i=0;i<150;i++)tick(1/60,0,650,false,0,0,true)
    const before=save()
    const d=JSON.parse(pauseReport())
    assert.equal(d.seconds,2)
    if(route===2)assert.equal(d.wave,1)
    else assert.ok(d.sideReport.length)
    assert.equal(save(),before)
    assert.deepEqual(JSON.parse(pauseReport()),d)
  }
})

test('Live frames omit settlement data and the final frame still includes it',()=>{
  load('{"mode":1}')
  let f=JSON.parse(start(1,0,800*16/9))
  assert.equal(f.debrief,undefined)
  for(let i=0;i<15000&&f.status==='playing';i++){
    f=JSON.parse(tick(1/60,0,650,false,0,0,true))
    if(f.status==='playing')assert.equal(f.debrief,undefined)
  }
  assert.notEqual(f.status,'playing')
  assert.ok(f.debrief.seconds>0)
  assert.equal(typeof f.debrief.sideReport,'string')
})

test('A missed retrace does not double the movement of the ground',()=>{
  const g={pendingTime:0}
  const tick=1/60
  for(let i=0;i<60;i++)assert.equal(flightDelta(g,tick),tick)
  for(const dt of [1/30,.054,.09,.12]){
    let total=flightDelta(g,dt)
    assert.ok(total<=tick*1.16,'jump '+total*128.25+'px')
    for(let i=0;i<120;i++)total+=flightDelta(g,tick)
    assert.ok(Math.abs(total-dt-2)<1e-9)
  }
})
test('The flight clock adapts without accumulating drift on slow or noisy displays',()=>{
  for(const pattern of [[1/30],[.015,.019,.014,.018],[1/55],[1/120],[.016,.016,.033]]){
    const g={pendingTime:0}
    let elapsed=0,flight=0
    for(let i=0;i<3600;i++){
      const dt=pattern[i%pattern.length],delta=flightDelta(g,dt)
      assert.ok(delta>0)
      elapsed+=dt
      flight+=delta
      assert.ok(Math.abs(flight-elapsed)<.12)
      if(i>200&&pattern.length===1)assert.ok(Math.abs(dt-delta)<1e-6)
    }
    assert.ok(Math.abs(elapsed-flight-g.pendingTime)<1e-9)
  }
})
test('Unity float32 frame intervals cost one simulation step at 60 Hz',()=>{
  const g={pendingTime:0}
  for(let i=0;i<12000;i++)assert.equal(flightDelta(g,Math.fround(1/60)),1/60)
  assert.equal(g.pendingTime,0)
})

test('back-to-back long frames share a budget, even with an early vsync afterwards',()=>{
  const g={pendingTime:0}
  const frames=[.117,.117,...Array(160).fill(1/60),.0162,.0001,1/30]
  let total=0,elapsed=0
  for(const frame of frames){
    const dt=flightDelta(g,frame)
    assert.ok(dt>0&&dt<.022,'unexpected scroll '+dt*128.25+'px')
    elapsed+=frame
    total+=dt
  }
  assert.ok(Math.abs(elapsed-total-g.pendingTime)<1e-9)
})
