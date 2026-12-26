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
// Double the long desks at slightly different tunings and entrance times.
// Bake the ensemble offline so an accented chord costs no extra DSP voices.
for(const name of ['horn','brass','lowBrass','strings','tremolo','cello','violins']){
  const source=clips[name]
  const group=new Float32Array(source.length)
  const brass=['horn','brass','lowBrass'].includes(name)
  for(const [lag,tune,gain] of [[0,1,.89],[.019,.996,.42],[.034,1.004,.36],[.047,.998,.32],[.072,1.002,.28]]){
    const start=Math.floor(rate*lag)
    for(let i=start;i<source.length;i++){
      const pos=(i-start)*tune
      const j=Math.floor(pos)
      if(j>=source.length-1)break
      const bloom=1-(brass?.16:.25)*Math.exp(-i/(rate*.24))
      group[i]+=(source[j]+(source[j+1]-source[j])*(pos-j))*gain*bloom
    }
  }
  clips[name]=group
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
    float(sustain.has(name)?.32:name==='granDrum'?.38:.08)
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
    const spacing=win?15/track.scenes[0].bpm:15/track.boss.bpm
    const sustain=win?.78:.25
    const notes=[['granDrum',win?0:-4,.68,0,0,win?.94:.44],['tuba',track.key,.37,0,0,win?1:.46]]
    // Retain the call sign even when a sortie ends before the first landmark.
    const [voice,signal]=track.order
    const motif=signal.replace(/[^1-9]/g,'')
    const tune=win?[0,track.scenes[0].note(+motif[1])-track.key,5,7]:[3,1,0,-5]
    tune.forEach((n,i)=>notes.push([win?'horn':'cello',track.key+n,.34,.14,i*spacing,i===3?sustain:spacing]))
    const answer=(win?track.scenes[0]:track.boss).note
    const signoff=win?voice:track.boss.instrument
    const responseAt=track.accents[1]*7.5/track.boss.bpm
    for(let i=0;i<3;i++) {
      const pitch=answer(+motif[(win?i:2-i)%motif.length])
      notes.push([signoff,pitch,win?.26:.22,-.26,responseAt+i*spacing,spacing])
    }
    notes.push(['strings',track.key+(win?3:1),.29,-.46,3*spacing,sustain])
    notes.push(['strings',track.key+7,.26,.49,3*spacing,sustain])
    notes.push(['horn',track.key,.36,-.12,3*spacing,sustain])
    if(win) notes.push(['cymbal',-6,.085,-.27,3*spacing,.78])
    phrase(win?1.7:1.05,notes)
  }
}

// A warning semitone over a pedal. The call hangs across the downbeat,
// with the longer answer left to the lower desks after the field drums.
const chords=[
  [0,3,7], [0,1,7], [0,3,5], [-5,0,3],
  [0,3,7], [1,5,8], [0,3,7], [-5,0,1],
  [-4,0,3], [-5,0,2], [0,3,7], [0,1,7],
  [1,5,8], [0,3,7], [-5,0,3], [-5,0,1]
]
const calls=[
  [0,1,0],[0,-5],[5,3,1],[0],
  [0,0,3],[1,0],[0,-5],[],
  [3,3,5],[2,0],[7,5,3],[1,0],
  [5,3,1],[0,0,-5],[-5,0],[1]
]
for(const [place,bpm] of [['base',90],['map',106],['bay',72]]) {
  const bar=240/bpm
  const notes=[]
  const base=place==='base',map=place==='map'
  for(const [i,[root,third,fifth]] of chords.entries()){
    const at=bar*i
    const rise=i>=8 && i<15
    const add=(name,pitch,level,pan,eighth,duration)=>
      notes.push([name,pitch,level,pan,at+eighth*bar/8,duration*bar/8])
    const weight=base ? (rise?1:.84) : map?.88:.87
    add('cello',root,.36*weight,-.39,0,6.4)
    add('tremolo',third-12,.24*weight,.54,.07,6.7)
    add('strings',fifth-12,.26*weight,-.6,.15,6.8)
    if(base || map) add('tuba',root,.25*weight,.1,0,4.5)
    if(base) {
      add('lowBrass',root,.32*weight,.26,.14,4)
      add('basses',root,.34,-.05,0,5.6)
      add('timpani',root+5,i%4===0?.51:.31,-.20,.025,3.6)
      add('granDrum',-5,i%4===0?.72:.48,0,0,4.4)
      add('tremolo',third,.16*weight,.44,3.7,4.55)
      add('cello',fifth,.27*weight,-.49,4.2,3.9)
      add('lowBrass',root,.35*weight,-.23,4.1,3.74)
      add('strings',root,.26*weight,.56,4,4.5)
      if(i%4!==3) add('field',-3,.15,.27,6,.78)
      add('granDrum',-2,.32,.22,4,2.9)
      if(rise) add('tremolo',fifth-12,.17,.36,.06,6.6)
      if(i%4===3) add('roll',-3,.36,.27,7,.94)
      if(i%8===0) add('cymbal',-4,.09,-.35,0,4.3)
    }
    if(map || (base && rise)){
      for(const k of (i%2 ? [0,1,4,7] : [0,3,4,6])){
        add(k%2?'bowUp':'bowDown',k===7?root-11:root-12,k===0?.36:.23,k%2?.42:-.45,k,.66)
        if(k===2 || k===6) add('field',k===2?-1:-3,.16,.26,k+.06,.68)
      }
      if(map) add('timpani',root+5,.29,.14,0,3)
    }
    if(!map && !base){
      add('basses',root,.24,-.05,0,4.2)
      add('cello',root,.26,.32,4.15,3.9)
      add('lowBrass',root,.21,-.21,0,4.6)
      if(i%2===0)add('granDrum',-6,.34,.1,0,3.4)
      if(i%4===2) add('anvil',-8,.057,.76,5.5,.6)
    }
    const theme=calls[i]
    const times=theme.length===3?[0,4.5,6]:theme.length===2?[0,5]:theme.length?[0]:[]
    for(const [j,t] of times.entries()){
      const duration=(times[j+1]??7.75)-t
      if(!base && i%4===1) continue
      const pitch=theme[j]
      const solo=base?'horn':map?'cello':'lowBrass'
      add(solo,pitch,.42*weight,.12,t+.045,duration*.93)
      if(base && (rise || !j)) add('lowBrass',pitch,.31,-.26,t+.11,duration*.88)
      if(base && duration>2) add('strings',pitch-12,.24,-.34,t+.09,duration*.95)
    }
  }
  phrase(bar*chords.length,notes)
}
const dst = new URL('../../Assets/Audio/Resources/',import.meta.url)
mkdirSync(dst,{recursive:true})
writeFileSync(new URL('FlightBank.bytes',dst),bank.subarray(0,offset))
console.log({missions:missions.length,scores:phrases.size,clips:names.length,totalNotes,bytes:offset})
