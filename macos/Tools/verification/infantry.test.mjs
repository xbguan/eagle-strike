import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { createGame,step,unitModel } from '../nativeRules/combat.mjs'
import { posts } from '../nativeRules/infantrySites.mjs'
import { onLand } from '../world/shore.mjs'

const depth=Math.sqrt(.75)
const dt=1/60
function payload(key){
  const file=new URL('../../Assets/World/Resources/FlightWorld/'+key+'.bytes',import.meta.url)
  return inflateRawSync(readFileSync(file).subarray(4))
}

// Read the same lots as FlightWorld.ApplyPlots. A destroyed building keeps
// its footprint, so its rubble is an obstacle even before the player arrives.
const plots=payload('plots')
function obstacles(id){
  const route=payload('route'+id),damage=payload('damage'+id)
  const lots=[]
  let i=0,j=0,k=plots.readInt32LE((id-1)*4)
  for(let tile=0;tile<10;tile++){
    const count=route.readInt32LE(i+4),indices=route.readInt32LE(i+8),total=route.readInt32LE(i+12)
    i+=16
    for(let n=0;n<total;n++){
      const scale=1+plots[k++]/100
      const x=route.readFloatLE(i)+plots.readInt8(k++),z=route.readFloatLE(i+8)+plots.readInt8(k++)
      const w=damage.readFloatLE(j)*scale/2,l=damage.readFloatLE(j+4)*scale/2,a=damage.readFloatLE(j+12)
      lots.push({x,z,w,l,c:Math.cos(a),s:Math.sin(a)})
      i+=24
      j+=24+12*damage.readInt32LE(j+20)
    }
    i+=count*13+indices*2
  }
  assert.equal(k,plots.readInt32LE(id*4))
  return lots
}
function clear(lots,x,D,r){
  const z=(D-12)/depth
  return !lots.some(b=>{
    const dx=x-b.x,dz=z-b.z
    return Math.abs(dx*b.c-dz*b.s)<b.w+r && Math.abs(dx*b.s+dz*b.c)<b.l+r
  })
}
function game(id,mode='standard'){
  const g=createGame(1422,id,undefined,mode)
  g.waves=[]
  g.nextDrop=g.player.cooldown=Infinity
  g.nextEncounter=g.mission.encounters.length
  g.player.hp=g.player.maxHp=500
  return g
}

test('infantry patrols reach and man the gun on all 22 routes',()=>{
  for(let id=1;id<=22;id++){
    const g=game(id),lots=obstacles(id)
    const fired=new Set(),seen=new Set(),occupied=new Set(),active=new Set()
    for(const [x,D,...rows] of posts[id-1]){
      assert.ok(clear(lots,x,D,37),'emplacement vs building '+id)
      for(let row=0;row<9;row++)for(let col=0;col<13;col++){
        if(!(rows[row] & 1<<col))continue
        const px=x+(col-6)*20,d=D+(4-row)*20*depth
        assert.ok(clear(lots,px,d,18),'path cell vs building '+id)
        for(const dx of [-17,0,17])for(const dz of [-17,0,17])
          assert.ok(onLand(g.mission,px+dx,400+dz,d),'path cell vs shore '+id)
      }
    }
    while(g.time<g.mission.duration-1){
      step(g,dt)
      for(const e of g.enemies){
        if(e.kind==='infantry'){
          seen.add(e.id)
          assert.ok(clear(lots,e.x,e.D,7),'building '+id)
          for(const x of [-6,6])for(const y of [-6,6])
            assert.ok(onLand(g.mission,e.x+x,e.y+y,g.distance),'shore '+id)
        }
        if(e.kind==='fort' && e.phase===1){
          occupied.add(e.id)
          if(e.volley)active.add(e.id)
        }
      }
      for(const v of g.events)if(v.type==='salvo' && v.kind==='infantry')fired.add(v.source)
    }
    assert.equal(seen.size,posts[id-1].length*2,'squad '+id)
    assert.equal(occupied.size,posts[id-1].length,'capture '+id)
    assert.ok(active.size>0 && fired.size>0,'mission '+id)
  }
})

function squad(){
  const g=game(1)
  while(g.time<30 && !g.enemies.some(e=>e.kind==='infantry' && e.y>70))step(g,dt)
  const soldiers=g.enemies.filter(e=>e.kind==='infantry')
  const gun=g.enemies.find(e=>unitModel(e)==='vacantMG')
  assert.equal(soldiers.length,2)
  assert.ok(gun && !gun.volley)
  return {g,gun,soldiers}
}

test('intercepting the runner forces the second soldier to take the post',()=>{
  const {g,gun,soldiers}=squad()
  const first=soldiers.find(e=>gun.runner===e.id)
  const second=soldiers.find(e=>gun.runner!==e.id)
  const before=g.score
  g.shots.push({x:first.x,y:first.y+15,vx:0,vy:-900,weapon:''})
  step(g,dt)
  assert.ok(!g.enemies.includes(first))
  assert.ok(g.events.some(v=>v.type==='explode' && v.kind==='infantry' && v.source===first.id))
  assert.equal(g.score-before,50)
  assert.equal(gun.runner,second.id)
  for(let i=0;i<300 && !gun.phase;i++)step(g,dt)
  assert.equal(unitModel(gun),'fieldMG')
  assert.ok(!g.enemies.includes(second))
  assert.equal(g.score-before,50,'boarding does not count as a kill')
})

test('an empty gun stays silent when the squad is defeated',()=>{
  const {g,gun,soldiers}=squad()
  for(const e of soldiers)g.shots.push({x:e.x,y:e.y+15,vx:0,vy:-900,weapon:''})
  for(let i=0;i<300;i++)step(g,dt)
  assert.ok(soldiers.every(e=>!e.hp))
  assert.equal(unitModel(gun),'vacantMG')
  assert.equal(gun.volley,0)
})

test('a destroyed post cannot be captured, survivors reposition and respect suppression',()=>{
  const {g,gun,soldiers}=squad()
  g.suppressedUntil=g.time+3.5
  for(let i=0;i<7;i++)g.shots.push({x:gun.x,y:gun.y+15,vx:0,vy:-900,weapon:''})
  const tracks=soldiers.map(()=>new Set())
  for(let i=0;i<205;i++){
    step(g,dt)
    soldiers.forEach((e,index)=>tracks[index].add(e.node))
  }
  assert.equal(gun.hp,0)
  assert.equal(gun.phase,0)
  assert.ok(tracks.every(t=>t.size>=2))
  assert.ok(soldiers.every(e=>e.hp>0 && !e.volley))
  for(let i=0;i<200;i++)step(g,dt)
  assert.ok(soldiers.some(e=>e.volley))
})

test('training and practice do not acquire campaign infantry',()=>{
  for(const mode of ['training','standard']){
    const g=game(1,mode)
    g.practice=mode==='standard'
    while(g.time<31)step(g,dt)
    assert.equal(g.nextSquad,0)
  }
})
