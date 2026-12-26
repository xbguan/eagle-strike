// Compare each position and ballistic parameter in the Metal bridge to the live simulation.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const url=new URL('../rules.mjs',import.meta.url)
const script=readFileSync(url,'utf8').replace(/from '([^']+)'/g,(_,s)=>"from '"+new URL(s,url).href+"'")
const rules=await import('data:text/javascript;base64,'+Buffer.from(script+'\nexport const live=()=>g').toString('base64'))
const buffer=rules.shotBuffer(),{names}=JSON.parse(rules.shotNames())
const runs=JSON.parse(readFileSync(new URL('./replays.json',import.meta.url))).runs
let racks=0,charging=0,secondary=0
let frames=0,shots=0,largest=0,unpacked=0,packed=0
const categories=new Set()
for(const run of runs){
  const {id,mode,ticks,controls}=run
  if(id===1){rules.load('{}');rules.change(1,mode)}
  rules.start(id,0,Math.fround(800*16/9))
  for(let i=0;i<ticks;i++){
    const k=Math.floor(i/6)*3
    const json=rules.tick(1/60,controls[k]/10,controls[k+1]/10,i%6===0&&!!controls[k+2],0,0,1)
    const live=rules.live().shots
    frames++
    assert(!json.includes('"shotCount":-1'),'Unexpected JSON fallback')
    if(i%120===0){
      const state=JSON.parse(json)
      assert.equal(state.shotCount,live.length)
      const g=rules.live()
      for(const e of g.enemies){
        const rack=e.mounts||e.pods
        if(!rack)continue
        const unit=state.units.find(u=>u.id===e.id)
        assert.equal(unit.port,rack[0].hp)
        assert.equal(unit.starboard,rack[1].hp)
        assert.equal(unit.span,rack[1].offset)
        racks++
        if(!e.mounts)continue
        const primary=e.y>35?1-e.cooldown/(.52*g.bossCadence):0
        const battery=e.sight?1-(e.nextBeat-g.time)/.36:0
        if(e.sight){
          assert.equal(unit.aimX,e.sight.x)
          assert.equal(unit.aimY,e.sight.y)
          secondary++
        }
        const charge=Math.min(1,Math.max(0,primary,battery))
        assert.equal(unit.charge,charge)
        if(charge>0)charging++
      }
      packed+=json.length
      state.shots=live.map(({x,y,vx,vy,weapon,pattern,enemy,turn,turnTime,age})=>({x,y,vx,vy,weapon,pattern,enemy:!!enemy,turn,turnTime,age}))
      delete state.shotCount
      unpacked+=JSON.stringify(state).length
    }
    largest=Math.max(largest,live.length)
    for(let j=0;j<live.length;j++){
      const s=live[j],o=j*10
      shots++
      categories.add(s.weapon||'')
      categories.add(s.pattern||'')
      if(buffer[o]!==Math.fround(s.x)||buffer[o+1]!==Math.fround(s.y)||
        buffer[o+2]!==Math.fround(s.vx)||buffer[o+3]!==Math.fround(s.vy)||
        names[buffer[o+4]]!==(s.weapon||'')||names[buffer[o+5]]!==(s.pattern||'')||
        !!buffer[o+6]!==!!s.enemy||buffer[o+7]!==Math.fround(s.turn||0)||
        buffer[o+8]!==Math.fround(s.turnTime||0)||buffer[o+9]!==Math.fround(s.age||0))
        throw Error('Shot mismatch '+[mode,id,i,j])
    }
  }
  assert.equal(rules.live().status,'won')
}
assert(racks>0&&charging>0&&secondary>0)
console.log('PASS',secondary,'secondary battery sights')
console.log('PASS',racks,'battery samples including',charging,'boss charge cues')
console.log('PASS',runs.length,'sorties',frames,'steps',shots,'projectiles. Peak',largest,[...categories].join(' '))
console.log('Every 120 steps, JSON code units',unpacked,'to',packed,'with separate Float32 projectile buffer')
