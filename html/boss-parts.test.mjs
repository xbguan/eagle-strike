import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, fortressScale, step } from './combat.mjs'
import { makeModel, animateBossModel, alignBossBatteries } from './models.mjs'
import { missions } from './campaign.mjs'

const dt=1/60
function encounter(id,width) {
  const g=createGame(width,id)
  g.waves=[]
  g.nextTarget=g.mission.targets.length
  g.time=g.mission.duration+3
  g.player.cooldown=20
  step(g,dt)
  const boss=g.enemies.find(e=>e.kind==='boss')
  boss.age=3
  boss.cooldown=20
  g.enemies=[boss]
  step(g,dt)
  return {g,boss}
}

for(const {id,bossType} of missions) {
  test('mission '+id+' has separate reversible gun meshes on the correct sides',()=>{
    const {boss}=encounter(id,1200)
    const kind=({plane:'boss',tank:'heavy-tank',fort:'heavy-fort'})[bossType] || bossType
    const template=makeModel(kind)
    const model=template.clone(true)
    for(const [i,name] of ['leftBattery','rightBattery'].entries()){
      const unit=model.getObjectByName(name)
      assert.ok(unit?.isMesh,name)
      assert.ok(unit.geometry.index.count>180)
      assert.ok(unit.geometry.attributes.position.array.every(Number.isFinite))
      assert.ok(unit.geometry.index.array.every(j=>j<unit.geometry.attributes.position.count))
      model.updateMatrixWorld()
      const p=unit.matrixWorld.elements
      assert.ok(Math.abs(p[12]-boss.mounts[i].offset)<.01)
      const y=['plane','wing','disc','airship','mech'].includes(bossType) ? 6 : -19
      assert.ok(Math.abs(.8660254*p[14]-.5*p[13]-y)<.01)
      boss.mounts[i].hp=0
      animateBossModel(model,boss,4)
      assert.equal(unit.visible,false)
      assert.equal(model.getObjectByName(i ? 'leftBattery' : 'rightBattery').visible,true)
      assert.equal(template.getObjectByName(name).visible,true)
      boss.mounts[i].hp=boss.mounts[i].maxHp
      animateBossModel(model,boss,5)
      assert.equal(unit.visible,true)
    }
    if(['plane','wing','disc','airship','mech'].includes(bossType)){
      for(let frame=0;frame<100;frame++){
        const angle=boss.angle=.13*Math.sin(frame*.17)
        model.rotation.set(0,angle,bossType==='mech' ? 0 : -1.3*angle,'YXZ')
        alignBossBatteries(model,boss)
        model.updateMatrixWorld()
        for(const [i,unit] of [model.leftBattery,model.rightBattery].entries()){
          const p=unit.matrixWorld.elements
          const x=boss.mounts[i].offset
          assert.ok(Math.abs(p[12]-x)<.01)
          assert.ok(Math.abs(.8660254*p[14]-.5*p[13]-(6-angle*x))<.01)
        }
      }
    }
  })
  test('mission '+id+' precision bomb and guns disable one side only',()=>{
    for(const width of [1422,420]) for(const side of [0,1]){
      const {g,boss}=encounter(id,width)
      const port=boss.mounts[side]
      const other=boss.mounts[1-side]
      const k=fortressScale(width)
      const x=boss.x+port.offset*k
      const mobile=['plane','wing','disc','airship','mech'].includes(bossType)
      const y=boss.y+(mobile ? 6-port.offset*boss.angle : -19)*k
      g.bombs.push({x,y,vy:0,life:dt})
      const hp=boss.hp
      step(g,dt)
      assert.ok(port.hp<port.maxHp)
      assert.equal(other.hp,other.maxHp)
      assert.equal(hp-boss.hp,mobile && bossType!=='mech' ? 16 : 20)
      for(let i=0;i<port.hp+4;i++)g.shots.push({x,y,vx:0,vy:0})
      step(g,dt)
      assert.equal(port.hp,0)
      assert.equal(other.hp,other.maxHp)
      assert.equal(g.disabled,1)
      assert.equal(g.score,450)
      assert.deepEqual(g.lock?.offsets,[other.offset*k])
      g.lock=null
      for(let i=0;i<6;i++){
        g.shots=[]
        boss.cooldown=0
        step(g,dt)
        for(const e of g.events){
          if(e.type==='salvo' && e.kind==='boss')assert.ok(Math.abs(e.x-boss.x-port.offset*k)>6)
        }
        if(g.lock?.source===boss)assert.deepEqual(g.lock.offsets,[other.offset*k])
        g.lock=null
      }
    }
  })
}

test('a hull hit and distant blast do not damage intact batteries',()=>{
  const {g,boss}=encounter(14,1200)
  for(const [x,y] of [[boss.x,boss.y],[boss.x+boss.mounts[0].offset,boss.y+150]]){
    const hp=boss.hp
    g.bombs.push({x,y,vy:0,life:dt})
    step(g,dt)
    assert.ok(boss.hp<hp)
    assert.ok(boss.mounts.every(m=>m.hp===m.maxHp))
  }
})
