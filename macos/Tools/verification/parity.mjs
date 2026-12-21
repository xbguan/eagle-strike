import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const root=new URL('../',import.meta.url).href
const url=new URL('rules.mjs',root)
const text=readFileSync(url,'utf8').replace(/from '([^']+)'/g,(_,u)=>"from '"+new URL(u,url).href+"'")
const r=await import('data:text/javascript;base64,'+Buffer.from(text+'\nexport const game=()=>g').toString('base64'))
const {fly}=await import(root+'verification/pilot.mjs')
const {createGame,createSurvival,inBlastZone}=await import(root+'nativeRules/combat.mjs')
const {missions,flightAccess,sideMission,dailyFlight}=await import(root+'nativeRules/campaign.mjs')
const {readHangar,equipment,trialEquipment}=await import(root+'nativeRules/hangar.mjs')
const width=Math.fround(800*16/9)
const parse=JSON.parse
const menu=()=>parse(r.change()),book=()=>parse(r.save()),start=(id,k)=>parse(r.start(id,k,width))
for(const [index,mode] of ['training','standard','veteran'].entries()){
  for(const progress of [0,22]){
    const records=Object.fromEntries(Array.from({length:progress},(_,i)=>[i+1,{score:1,seconds:50,stars:1}]))
    const hangar=readHangar({mounted:['wing']})
    r.load(JSON.stringify({[mode]:records,mode:index,hangar}))
    const jobs=menu().jobs
    for(const m of missions){
      const access=flightAccess(m,records,mode)
      assert.equal(jobs[m.id-1].access,access)
      for(const kind of [0,1]){
        if(access==='locked'){assert.throws(()=>start(m.id,kind),/Locked/);continue}
        const stage=kind?sideMission(m,mode):m
        const plane=equipment(hangar)
        if(kind&&stage.assignment.kind==='solo')plane.support=''
        start(m.id,kind)
        const {trial,practice,daily,...actual}=r.game()
        assert.deepEqual(actual,createGame(width,m.id,plane,mode,stage))
        const markers=kind?jobs[m.id-1].sideMarks:jobs[m.id-1].marks
        assert.deepEqual(markers,actual.mission.encounters.map(([at])=>at/stage.duration),
          mode+' route '+m.id+' branch '+kind+' HUD timeline')
        assert.equal(practice,access==='practice')
        assert.equal(book().hangar.mounted[0],'wing')
      }
    }
    start(1,2)
    const {trial,practice,daily,...actual}=r.game()
    assert.deepEqual(actual,createSurvival(width,equipment(hangar)))
    start(1,3)
    assert.deepEqual(r.game().aircraft,trialEquipment(hangar,dailyFlight().day))
    assert(r.game().practice)
  }
}
console.log('PASS 264 main/side route access + initial game states, solo, daily & survival')
console.log('PASS 22 campaign and 22 side HUD timelines in all three modes')
r.load('{}')
start(1,0)
const scene=r.game()
scene.player.invuln=60
let bridgeTanks=0,bankSamples=0
for(let i=0;i<1200;i++){
  const frame=parse(r.tick(1/30,540,650,false,0,0,true))
  for(const e of scene.enemies){
    if(e.D===3990){
      assert.equal(frame.units.find(u=>u.id===e.id).altitude,29)
      bridgeTanks++
    }
    if(e.kind==='bomber'&&e.slot!=null&&e.angle){
      assert.equal(frame.units.find(u=>u.id===e.id).bank,-.3*e.angle)
      bankSamples++
    }
  }
}
assert(bridgeTanks>0&&bankSamples>0)
console.log('PASS bridge deck clearance and bomber banking',bridgeTanks,bankSamples)
r.load('{"hangar":{"parts":10000}}')
r.change(2,4)
for(let i=0;i<4;i++){
  for(let n=0;n<4;n++){r.change(3,i);r.change(6,i)}
  r.change(5,i)
  assert.equal(menu().plane.supportLevel,3)
}
r.change(4,2)
r.change(7,0)
const before=menu()
assert.equal(before.parts,10000-(470+340)*4)
assert.deepEqual(parse(r.load(r.save())),before)
console.log('PASS upgrades, cap, paints, mounts, save reload')
function play(id,kind,auto=true){
  start(id,kind)
  const g=r.game()
  let out
  for(let n=0;n<5000&&g.status==='playing';n++){
    const {x,y,bomb}=auto?fly({...g,bombLocks:g.enemies.filter(e=>(e.D!=null||e.kind==='boss')&&inBlastZone(g,e)).map(e=>e.id)}):{x:0,y:650,bomb:false}
    out=r.tick(.05,x,y,bomb,0,0,true)
  }
  const {status,score,stars,reward,practice,rescue}=parse(out)
  return {status,score,stars,reward,practice,rescue}
}
r.load('{"mode":0}')
assert.equal(play(1,1).status,'won')
assert.equal(menu().next,1)
assert.equal(menu().jobs[0].cleared,true)
const main=play(1,0)
assert.equal(main.status,'won')
assert(!r.game().sideAward)
assert.equal(menu().next,2)
assert.equal(menu().checkpoint,2)
assert.equal(play(3,0).reward,0)
assert.equal(menu().checkpoint,2)
r.change(1,1)
assert.equal(menu().checkpoint,1)
r.change(1,0)
assert.equal(menu().checkpoint,2)
start(1,0)
assert.equal(parse(r.load(r.save())).checkpoint,1)
const daily=menu().daily
r.load('{"mode":0}')
assert.equal(play(daily,3).reward,100)
assert.equal(play(daily,3).reward,0)
assert.equal(menu().next,1)
r.load('{}')
assert.equal(play(1,0,false).status,'lost')
const parts=menu().parts
assert.equal(parse(r.recover()).status,'playing')
assert.equal(menu().parts,parts-80)
assert.equal(play(1,2,false).score,menu().best)
assert(menu().wave>=1)
r.load('{}')
start(1,2)
for(let i=0;i<120;i++)r.tick(1/60,0,650,false,0,0,true)
r.change(8,0)
assert.equal(parse(r.load(r.save())).wave,1)
for(const raw of ['{','null','{"mode":9}','{"standard":{"1":{}}}']){
  const m=parse(r.load(raw))
  assert.equal(m.index,1)
  assert.equal(m.jobs[1].access,'locked')
}
console.log('PASS side award, checkpoints, practice, daily limit, rescue, survival, invalid saves')
const {visualBank}=await import(root+'nativeRules/motion.mjs')
for(const fps of [30,60,120,180]){
  const p={x:0,lastX:0}
  const step=dir=>{
    p.lastX=p.x
    p.x+=dir*640/fps
    return visualBank(p,1/fps)
  }
  for(let i=0;i<fps/5;i++)step(1)
  assert(Math.abs(p.renderBank-.492)<.002)
  for(let i=0;i<fps/5;i++)step(-1)
  assert(p.renderBank<-.44)
  for(let i=0;i<fps/2;i++)step(0)
  assert(Math.abs(p.renderBank)<.01)
}
console.log('PASS 30/60/120/180 FPS roll, reversal and release')

r.load('{}')
start(1,0)
const pilot=r.game().player
const reference={...pilot}
let simulated=0
for(const dt of [1/60,.117,...Array(48).fill(1/60)]){
  const state=parse(r.tick(dt,320,650,false,0,0,true))
  simulated+=state.advance
  assert(Math.abs(simulated-state.time)<1e-8)
  assert(state.advance<=1/30+1e-7)
  reference.x=pilot.x
  reference.lastX=pilot.lastX
  assert(Math.abs(visualBank(reference,state.advance)-state.player.renderBank)<1e-7)
}
assert(Math.abs(simulated-(.117+49/60))<1e-8)
console.log('PASS 117 ms stall, bank and simulation advance together, debt repaid')
