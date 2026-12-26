// A first-clear budget: the initial 160 parts, then the 80 clear bonus
// and 6,000 points per sortie. No farming, rescue or assault premium.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {equipment,readHangar,upgrade} from '../nativeRules/hangar.mjs'
import {createGame,enableAssault,inBlastZone,step} from '../nativeRules/combat.mjs'
import {fly} from './pilot.mjs'

// Optionally use recorded ordinary Standard first clears as the same
// earned budget for all three difficulties. Never open a pilot save.
const earned=process.argv.includes('--earned')
const scores=earned?JSON.parse(readFileSync(new URL('replays.json',import.meta.url),'utf8'))
  .runs.filter(row=>row.mode===1).map(row=>row.score):[]
const ids=process.argv.slice(2).filter(arg=>arg!=='--earned').map(Number)
const hangar=readHangar()
hangar.mounted[0]='wing'
const upgrades=[0,1,2,3,0,1,2,3,0,1,2,3]
for(let id=1;id<=22;id++){
  if(id>1)hangar.parts+=80+Math.floor((earned?scores[id-2]:6000)/150)
  while(upgrades.length && upgrade(hangar,0,upgrades[0]))upgrades.shift()
  if(ids.length && !ids.includes(id))continue
  const plane=equipment(hangar)
  for(const mode of ['standard','veteran','ace']){
    const results=[]
    for(const cadence of [6,9,12,15,18]){
      const g=createGame(Math.fround(800*16/9),id,plane,mode)
      if(mode==='ace')enableAssault(g)
      let arrival=0,hitAtBoss=0,ticks=0,input
      while(g.status==='playing' && ticks<14400){
        if(ticks%cadence===0){
          const bombLocks=g.player.bombs && !g.bombs.length ?
            g.enemies.filter(e=>(e.D!=null || e.kind==='boss') && inBlastZone(g,e)).map(e=>e.id):[]
          input=fly({...g,bombLocks})
        }
        step(g,1/60,{mouse:true,x:input.x,y:input.y,bomb:!!input.bomb && ticks%cadence===0})
        ticks++
        if(g.bossSpawned){
          if(!arrival)arrival=ticks
          if(g.events.some(e=>e.type==='hurt'))hitAtBoss++
        }
      }
      assert.ok(!g.rescued && g.status!=='playing')
      results.push([cadence,g.status==='won'?'win':arrival?'boss':'route',g.hits,hitAtBoss,arrival?ticks-arrival:0])
    }
    console.log(JSON.stringify({id,mode,levels:hangar.levels[0],results}))
  }
}
