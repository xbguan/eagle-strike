import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {fly,elite} from './pilot.mjs'
import {inBlastZone} from '../nativeRules/combat.mjs'

// Expose the internal state to the offline pilot only. All player inputs and
// progression still go through the production entry points of the Mac app.
const source=new URL('../rules.mjs',import.meta.url)
const text=readFileSync(source,'utf8').replace(/from '([^']+)'/g,
  (_,url)=>"from '"+new URL(url,source).href+"'")
const controls=await import('data:text/javascript;base64,'+
  Buffer.from(text+'\nexport const observe=()=>g\n').toString('base64'))
const width=Math.fround(800*16/9)
const file=new URL('./replays.json',import.meta.url)
const recorded=process.argv.includes('--verify') ? JSON.parse(readFileSync(file,'utf8')).runs : null
const runs=[]
const tick=(data,i)=>{
  const k=Math.floor(i/6)*3
  return controls.tick(1/60,data[k]/10,data[k+1]/10,i%6===0 && !!data[k+2],0,0,true)
}
for(let mode=0;mode<3;mode++){
  controls.load('{}')
  controls.change(1,mode)
  for(let id=1;id<=22;id++){
    const expected=recorded?.[runs.length]
    const inputs=expected?.controls||[]
    const save=controls.save()
    for(const pilot of (mode===2?[elite,fly]:[fly,elite])){
      controls.load(save)
      let frame=controls.start(id,0,width)
      const g=controls.observe()
      assert(!g.practice && g.aircraft.id===0 && !g.aircraft.support)
      let ticks=0
      while(g.status==='playing' && ticks<(expected?.ticks??14400)){
        if(!expected && ticks%6===0){
          const bombLocks=g.player.bombs && !g.bombs.length ?
            g.enemies.filter(e=>(e.D!=null||e.kind==='boss')&&inBlastZone(g,e)).map(e=>e.id):[]
          const goal=pilot({...g,bombLocks})
          inputs.push(Math.round(goal.x*10),Math.round(goal.y*10),goal.bomb ? 1 : 0)
        }
        frame=tick(inputs,ticks++)
      }
      if(g.status!=='won' && !expected){
        inputs.length=0
        continue
      }
      const {status,score,kills,stars}=JSON.parse(frame)
      assert.equal(status,'won')
      const row={mode,id,ticks,score,kills,stars,controls:inputs}
      if(expected)assert.deepEqual(row,expected)
      runs.push(row)
      console.log(mode,id,ticks,score,kills,stars)
      break
    }
    assert.equal(runs.length,mode*22+id)
  }
}
if(!recorded)writeFileSync(file,JSON.stringify({runs}))
console.log('Verified',runs.length,'sorties',runs.reduce((n,r)=>n+r.ticks,0),'ticks')
