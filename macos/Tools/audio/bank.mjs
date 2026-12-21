import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {missions,sectorAt} from '../nativeRules/campaign.mjs'
import {soundtrack,scoreBeat} from '../nativeRules/soundtrack.mjs'
import {makeClips} from './samples.mjs'

const rate=32000
const clips=makeClips(rate)
// Pre-cut, tuned mono sections. Keep the procedural effects' seeded sequence.
for(const name of ['horn','brass','lowBrass','tuba','stab','strings','tremolo','violins','cello','granDrum','bowUp','bowDown']){
  const wav=readFileSync(new URL('./orchestra/'+name+'.wav',import.meta.url))
  assert.equal(wav.readUInt32LE(24),rate)
  assert.equal(wav.readUInt16LE(22),1)
  assert.equal(wav.readUInt16LE(34),16)
  assert.equal(wav.readUInt32LE(40),wav.length-44)
  clips[name]=Float32Array.from({length:(wav.length-44)/2},(_,i)=>wav.readInt16LE(44+2*i)/32768)
}
clips.pursuit=clips.bowUp
const names = Object.keys(clips)
const bank = Buffer.alloc(12*1024*1024)
let offset=0
const int = x=>{offset=bank.writeInt32LE(x,offset)}
const float = x=>{assert(Number.isFinite(x));offset=bank.writeFloatLE(x,offset)}
int(rate)
int(names.length)
for (const name of names) {
  const data=clips[name]
  bank[offset++]=name.length
  offset+=bank.write(name,offset)
  int(data.length)
  for(let i=0;i<data.length;i++) {
    let v=data[i]
    if(name==='fire' || name==='hit') {
      const t=i/rate
      v*=Math.min(1,t/.002)*Math.exp(-t/(name==='fire'?.016:.01))
    }
    assert(Number.isFinite(v))
    offset=bank.writeInt16LE(Math.round(Math.max(-1,Math.min(1,v))*32767),offset)
  }
}

let totalNotes=0
const sustain=new Set(['strings','brass','horn','lowBrass','cello','reed','violins','tremolo','tuba'])
function phrase(duration,notes) {
  float(duration)
  notes.sort((a,b)=>a[4]-b[4])
  assert(notes.length>0)
  int(notes.length)
  for (const [name,pitch,volume,pan=0,at=0,hold=0] of notes) {
    const index=names.indexOf(name)
    assert(index>=0 && at>=0 && at<duration)
    int(index)
    float(at)
    float(2**(pitch/12))
    float(volume*Math.cos((pan+1)*Math.PI/4))
    float(volume*Math.sin((pan+1)*Math.PI/4))
    float(hold)
    float(sustain.has(name)?.27:name==='granDrum'?.34:.08)
    totalNotes++
  }
}

int(missions.length)
const phrases=new Set()
for (const m of missions) {
  const track=soundtrack[m.id-1]
  assert.equal(m.sectors.length,track.scenes.length)
  for(const k of [1,3,4])assert.equal(track.order[k].length,track.ticks,m.title)
  float(({storm:.156,alpine:.129,cloud:.114,ice:.102,forest:.057,night:.048,harbor:.062})[m.theme]??.076)
  float(m.theme==='storm'?.135:m.theme==='delta'?.061:0)
  float(m.naval?.148:0)
  int(track.scenes.length)
  for(let i=0;i<track.scenes.length;i++) {
    let t=0
    while(sectorAt(m,t)<i) t+=.001
    float(t)
  }
  for(let i=0;i<track.scenes.length+3;i++) {
    const phase=Math.max(0,i+1-track.scenes.length)
    const part=phase ? track.boss : track.scenes[i]
    const step=30/(part.bpm+(phase===3 ? 12 : phase===2 ? 7 : 0))
    const count=track.ticks*8
    const notes=[]
    for(let beat=0;beat<count;beat++) {
      const pressure=beat<track.ticks*2 && !i ? .38 : .76
      scoreBeat((...args)=>notes.push(args),track,beat,phase?beat:-1,step,beat*step,beat===0,pressure,phase,part)
    }
    assert(notes.some(n=>n[0]==='field') && notes.some(n=>n[0]==='timpani'),m.title)
    const score=JSON.stringify(notes)
    assert(!phrases.has(score),m.title+' repeated score')
    phrases.add(score)
    phrase(step*count,notes)
  }
  for (const win of [true,false]) {
    // Leave space for the room tail before the result screen pauses audio.
    const spacing=win?.125:.105
    const sustain=win?.78:.25
    const notes=[['granDrum',win?0:-4,.68,0,0,win?.94:.44],['tuba',track.key,.37,0,0,win?1:.46]]
    const tune=win?[0,7,9,12]:[7,3,2,0]
    tune.forEach((n,i)=>notes.push([win?'brass':'cello',track.key+n,.34,.14,i*spacing,i===3?sustain:spacing]))
    notes.push(['strings',track.key+(win?4:3),.29,-.46,3*spacing,sustain])
    notes.push(['strings',track.key+7,.26,.49,3*spacing,sustain])
    notes.push(['horn',track.key,.36,-.12,3*spacing,sustain])
    if(win) notes.push(['cymbal',-3,.16,-.27,3*spacing,.78])
    phrase(win?1.7:1.05,notes)
  }
}
const dst = new URL('../../Assets/Audio/Resources/',import.meta.url)
mkdirSync(dst,{recursive:true})
writeFileSync(new URL('FlightBank.bytes',dst),bank.subarray(0,offset))
console.log({missions:missions.length,scores:phrases.size,clips:names.length,totalNotes,bytes:offset})
