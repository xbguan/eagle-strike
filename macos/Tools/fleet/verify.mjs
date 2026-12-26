import {readdirSync,readFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createGame,step,unitModel} from '../nativeRules/combat.mjs'

function checkMuzzle(joint,tips,e,shots,cue){
  const rim=tips.filter(([x])=>shots%2===0?x<0:x>0)
  assert(rim.length>=8)
  const centre=axis=>rim.reduce((total,p)=>total+p[axis],0)/rim.length
  const a=-e.aimAngle,c=Math.cos(a),s=Math.sin(a)
  const x=e.x+joint[0]+centre(0)*c+centre(2)*s
  const y=e.y-(joint[2]+centre(2)*c-centre(0)*s)*Math.cos(Math.PI/6)-(joint[1]+centre(1))*.5
  assert(Math.hypot(cue.x-x,cue.y-y)<.5,'flash outside muzzle')
}

function checkMachineGuns(joint,tips){
  for(const mode of ['training','standard','veteran']){
    const g=createGame(1200,4,undefined,mode)
    g.waves=[]
    g.nextTarget=g.mission.targets.findIndex(t=>t[0]===2549)
    g.time=(2549-480)/95
    g.nextEncounter=g.mission.encounters.length
    g.player.cooldown=10
    g.player.x=240
    let shots=0,last=0
    for(let i=0;i<180;i++){
      step(g,1/60,{mouse:true,x:shots?-330:240,y:660})
      const e=g.enemies[0]
      assert.equal(unitModel(e),mode==='training'?'fort':'twinMG')
      for(const cue of g.events){
        if(cue.type!=='salvo'||cue.kind!=='fort')continue
        if(mode==='training')assert.equal(cue.weapon,'flak')
        else{
          assert.equal(cue.weapon,'tracer')
          assert.equal(cue.pattern,'burst')
          checkMuzzle(joint,tips,e,shots,cue)
          assert(Math.abs(cue.heading-Math.atan2(240-cue.x,660-cue.y))<1e-6)
          if(shots)assert(i-last===7||i-last===8)
          last=i
        }
        shots++
      }
    }
    assert.equal(shots,mode==='training'?1:mode==='standard'?4:5)
  }
}

// Project the two actual muzzle rims from the exported Unity mesh. Evade
// after the first lock so the director must commit to its original target.
function checkBattery(armored,joint,tips){
  const g=createGame(1200,1,undefined,'standard')
  g.waves=[]
  g.nextTarget=g.mission.targets.length
  g.nextEncounter=g.mission.encounters.length
  g.player.cooldown=10
  g.player.x=220
  const e={id:100,kind:'fort',x:-55,y:180,D:220,armored,age:0,cooldown:.3,hp:10,maxHp:10,angle:0,volley:0,flash:0}
  g.enemies.push(e)
  let shots=0
  for(let i=0;i<180;i++){
    step(g,1/60,{mouse:true,x:i<27?220:-330,y:650})
    for(const cue of g.events){
      if(cue.type!=='salvo'||cue.kind!=='fort')continue
      checkMuzzle(joint,tips,e,shots,cue)
      assert.equal(cue.pattern==='lock',armored&&shots===0)
      assert(Math.abs(cue.heading-Math.atan2((shots===0?220:-330)-cue.x,650-cue.y))<1e-6)
      assert(g.shots.some(p=>p.enemy&&Math.abs(p.heading-cue.heading)<1e-6))
      shots++
    }
  }
  assert.equal(shots,2)
}

const base=new URL('../../Assets/Fleet/Resources/Airframes/',import.meta.url)
const keys=readdirSync(base).filter(s=>s.endsWith('.bytes'))
const panelled=['diver','rangefinder','cutter','minelayer','buoy','ambush']
assert.equal(keys.length,55)
for(const name of [...panelled,'railEngine','railGun','railBed']){
  assert(keys.includes(name+'.bytes'),name+' missing')
  assert(existsSync(new URL(name+'.bytes.meta',base)),name+' missing Unity metadata')
}
let triangles=0,parts=0,skins=0,rotors=0
for(const key of keys){
  const data=readFileSync(new URL(key,base))
  let offset=0
  const integer=()=>{offset+=4;return data.readInt32LE(offset-4)}
  const number=()=>{offset+=4;const n=data.readFloatLE(offset-4);assert(Number.isFinite(n));return n}
  const count=integer()
  const names=[]
  let axleFloor=Infinity,railTop=-Infinity,turntable
  assert(count>0)
  for(let i=0;i<count;i++){
    const length=data[offset++]
    const name=data.toString('utf8',offset,offset+length)
    offset+=length
    const parent=integer()
    assert(parent<i && parent>=(i?0:-1))
    names.push(name)
    const joint=Array.from({length:10},number)
    const verts=integer()
    if(!verts)continue
    const size=integer()
    assert(size>0 && size%3===0)
    assert(number()<=1)
    assert(number()>=0)
    if(integer()){
      const skin=panelled.includes(key.split('.')[0])?'fighter-skin.jpg':key.replace('.bytes','-skin.jpg')
      assert(existsSync(new URL(skin,base)))
      skins++
    }
    const pitch=new Set()
    const tips=[]
    for(let j=0;j<verts;j++){
      const x=number(),y=number(),z=number()
      if(name==='body'&&(key==='railEngine.bytes'||key==='railGun.bytes')){
        axleFloor=Math.min(axleFloor,y)
        // The opposite gun reaches 58.17 from the pivot, 82 from the next car.
        if(x<=-23.8||key==='railGun.bytes'&&x>=23.8)assert(y<25.3,'fitting obstructs the barrel sweep')
      }
      if(key==='railBed.bytes')railTop=Math.max(railTop,y)
      if(name==='cradle'&&z< -57.74)tips.push([x,y,z])
      if(name==='turret'&&z<(key==='twinMG.bytes'?-42.99:-57.7))tips.push([x,y,z])
      if(name==='turret'&&key==='cutter.bytes'&&z<=-14)tips.push([x,y,z])
      if(name==='propeller' && Math.hypot(x,y)>7)pitch.add(z)
      for(let k=0;k<3;k++)number()
      offset+=4
      number()
      number()
    }
    if(name==='turret'&&key==='twinMG.bytes')checkMachineGuns(joint,tips)
    if(name==='turret'&&(key==='fort.bytes'||key==='director.bytes'))checkBattery(key==='director.bytes',joint,tips)
    if(name==='turret'&&key==='ambush.bytes')checkBattery(false,joint,tips)
    if(key==='railGun.bytes'){
      if(name==='turret')turntable=joint
      if(name==='cradle'){
        assert.equal(names[parent],'turret')
        checkBattery(false,joint.slice(0,3).map((v,i)=>v+turntable[i]),tips)
      }
    }
    if(name==='turret'&&key==='cutter.bytes'){
      assert.deepEqual(joint.slice(0,3),[0,8,-14])
      for(const side of [-1,1]){
        const rim=tips.filter(p=>side*p[0]>0)
        assert(rim.length>=8)
        const centre=k=>rim.reduce((sum,p)=>sum+p[k],0)/rim.length
        assert(Math.abs(centre(0)-side*2.2)<.01&&Math.abs(centre(1)-4)<.01&&centre(2)===-14)
      }
    }
    if(name==='propeller'){
      assert(pitch.size>=20, key+' missing twisted blade sections')
      rotors++
    }
    for(let j=0;j<size;j++){
      assert(data.readUInt16LE(offset)<verts)
      offset+=2
    }
    triangles+=size/3
    parts++
  }
  assert.equal(offset,data.length)
  if(key==='railGun.bytes'||key==='railEngine.bytes')assert(Math.abs(axleFloor-3.85)<.001)
  if(key==='railBed.bytes')assert(Math.abs(railTop-3.85)<.001)
  assert(names.includes('body'))
  const requireNames={
    diver:['propeller','canopy','brakes','payload'],rangefinder:['turret','reflector','lens'],
    cutter:['turret'],minelayer:['canopy','propeller','payload'],buoy:['beacon'],
    ambush:['turret','netL','netR'],railGun:['turret','cradle'],
    burner:['turret'],twinMG:['turret'],siege:['turret'],
    tank:['turret'],fort:['turret'],director:['scanner','turret'],airship:['leftBattery','rightBattery','fan'],mech:['leftStep','rightStep','shoulders','breastplate'],
    rotor:['rotorHub','leftPod','rightPod'],submarine:['submergedHull'],disc:['scanner'],launcher:['rack','missile']
  }
  for(const n of requireNames[key.split('.')[0]]??[])assert(names.includes(n))
  if(['boss','wing','heavy-tank','heavy-fort','train','ship','carrier','mech','airship','disc'].includes(key.split('.')[0])){
    for(const side of ['leftBattery','rightBattery'])assert.equal(names.filter(n=>n===side).length,1,key+' '+side)
  }
}
assert.equal(rotors,36)
console.log({models:keys.length,parts,skins,triangles,rotors})
