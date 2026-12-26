import { arrangements,fieldOrders } from './arrangements.mjs'

// Tonic offsets are relative to the sampled A. A score cell is an eighth note.
// Digits 1–9 are scale degrees, dots prolong the preceding note and '-' rests.
const scales = {
  minor:[0,2,3,5,7,8,10],
  harmonic:[0,2,3,5,7,8,11],
  dorian:[0,2,3,5,7,9,10],
  major:[0,2,4,5,7,9,11],
  mixolydian:[0,2,4,5,7,9,10],
  phrygian:[0,1,3,5,7,8,10],
  lydian:[0,2,4,6,7,9,11]
}

// The beat groups also determine accents for the bass, drums and pickups.
const meters = {
  '4/4':[0,4],
  '3/4':[0,2,4],
  '6/8':[0,3],
  '7/8':[0,2,4],
  '9/8':[0,3,6],
  '5/4':[0,4,8]
}

function piece(title,key,bpm,meter,mode,lead,chords,melody,description) {
  const ticks = Number(meter[0]) * (meter[2]==='4' ? 2 : 1)
  const bars = melody.split(' ')
  function pitch(mode) {
    const scale = scales[mode]
    return degree=>{
      const n=degree-1
      return key+scale[(n%7+7)%7]+12*Math.floor(n/7)
    }
  }
  function arrange(part) {
    return {...part,bars:part.phrase.split(' '),note:pitch(part.mode)}
  }
  return {title,key,bpm,meter,mode,lead,ticks,bars,chords,description,arrange,accents:meters[meter]}
}

// Each four-bar call has a separate eight-bar harmonic progression. No recorded
// audio is embedded: all parts are played by the shared orchestral sample bank.
export const soundtrack = [
  piece('河谷警戒',0,108,'4/4','minor','horn','11651125',
    '1...5-21 6..5-2.. 4..32-1. 5...21--',
    '号角在低弦上发出长短两次警报，最后一拍留给桥头火力。'),
  piece('林线迫近',-2,114,'6/8','phrygian','cello','12151615',
    '2..1-- 1.215. 4..2.1 2-1...',
    '林线下大提琴以半音短促反复，低鼓重击后留下空拍。'),
  piece('麦田伏击',-2,130,'6/8','phrygian','lowBrass','12151121',
    '1...2- 1-21.. 5..21- 2..1..',
    '麦浪下铜管从持续低音上擦过半音，截击前只剩两下警告。'),
  piece('闸门震动',-4,119,'7/8','phrygian','cello','12141125',
    '1..21-- 2.1..5- 4...2-1 2..1...',
    '大提琴每七拍向下逼近一次，闸门的回声顶住节拍。'),
  piece('煤场铁幕',-5,126,'4/4','harmonic','lowBrass','16151165',
    '1..1-5.. 6...5-1. 4.4--21. 5...71--',
    '低铜管同音重击，炉口的闷响压住末尾的升导音。'),
  piece('铁轨追逐',0,136,'5/4','minor','cello','15171175',
    '1..1-51... 7..5--2.1. 4.3-2..1.. 5..5-21---',
    '大提琴沿轨道五拍推进，列车过桥时弓尾骤停。'),
  piece('河雾哨戒',-3,89,'6/8','minor','horn','17141145',
    '1....- 7..5.- 4...21 5..1--',
    '远处号角在雾中下沉，闷响之间只留下短促的应答。'),
  piece('双湾封锁',0,117,'9/8','phrygian','lowBrass','12151126',
    '5...2.1-- 1..21..5- 6....5.21 2..1...--',
    '封锁线上低铜管分两次逼近，半音持续到舰炮开火。'),
  piece('港区夜袭',-1,93,'3/4','harmonic','cello','16151175',
    '6..5-- 1...71 4-32.. 5....-',
    '港口大提琴逐次收短，末段悬在属音上。'),
  piece('暗礁警讯',0,128,'7/8','phrygian','cello','12151145',
    '1-1..2- 2..1--5 4...21- 5.2-1..',
    '短促低弓在礁石回响之间发出断续的警讯。'),
  piece('风墙之内',-4,137,'6/8','harmonic','horn','15161165',
    '1-5... 6..51- 4-21.. 5.71--',
    '风暴中的长号音被重鼓截断，升导音逼向主音。'),
  piece('雪林巡猎',-2,96,'4/4','minor','cello','14171165',
    '1..-1..5 4...3-2. 6..51.-1 7..5-1..',
    '贴近地表的低弦重音在林间逐次逼近。'),
  piece('冰下潜伏',0,84,'6/8','phrygian','cello','12141125',
    '2...1- 1..2-1 5...2. 1..1--',
    '冰层下持续的低音与半音摩擦交替出现。'),
  piece('山口伏兵',0,112,'3/4','harmonic','horn','16151145',
    '5...1- 6..5.1 4.2-1. 5..7-1',
    '军号压低音区，山隘反射的回声总在重拍前中止。'),
  piece('午夜齿轮',-5,106,'5/4','phrygian','lowBrass','12171125',
    '1...21-1.. 4..2..1--- 5.5-2..1.. 2...1-1...',
    '低铜管隔着铁轮的五拍反复叠出警报。'),
  piece('渡口围猎',0,120,'6/8','minor','cello','17161145',
    '1.1-5. 6.5..- 4..321 5--1..',
    '渡船擦过岸边时，压弦的下行音型在喘息间反复。'),
  piece('穹顶火线',-1,125,'4/4','harmonic','lowBrass','14151165',
    '5..1--1. 4...2-1. 6..5.1-- 7.1..5..',
    '低铜管短句在拱廊里拖出长音，掩体后接连传来炮声。'),
  piece('静默频带',-3,132,'7/8','minor','cello','17151175',
    '1-11... 7..5--1 4-3.21- 5...21-',
    '失联信号被切成短句，低弦在空拍间逐渐收紧。'),
  piece('舰列压境',-4,122,'4/4','phrygian','horn','12151145',
    '1...5..2 2.1--1.. 4...2.1- 5..21...',
    '舰队逼近时号角停在小二度，低弦压住潮声。'),
  piece('云层追猎',0,107,'9/8','minor','cello','17151165',
    '5...32.1- 7..5--1.. 6..5.2..1 4...21---',
    '厚云中弦乐向低音收束，长短不同的空拍留下追兵的回声。'),
  piece('拂晓封锁',0,134,'5/4','phrygian','lowBrass','12151125',
    '1.1--2..1. 4..21--1.. 5..5-2.1.. 2...1..1--',
    '机场上空号角两次急停，低铜管以半音压迫航线。'),
  piece('最后防线',0,142,'4/4','harmonic','lowBrass','16151165',
    '1...5-1. 6.5..2-1 4..21--1 5.7-1...',
    '河谷号角在低音区重现，升导音下藏着最后一轮炮火。')
]

// Use the four-bar route theme as an answer to each sector's opening call.
soundtrack.forEach((track,i)=>{
  track.id=i+1
  track.order=fieldOrders[i]
  const {scenes,boss,pulse}=arrangements[i]
  track.pulse=pulse
  track.scenes=scenes.map(track.arrange)
  track.boss=track.arrange(boss)
  track.boss.counter=boss.counter.split(' ')
  track.bpm=track.scenes[0].bpm
  track.preview=[...track.scenes,track.boss]
  track.previewDuration=track.preview.reduce((t,p)=>t+track.ticks*60/p.bpm,0)
})

export function previewPart(track,time) {
  let position=time%track.previewDuration
  for(const part of track.preview) {
    position-=track.ticks*60/part.bpm
    if(position<0) return part
  }
  return track.scenes[0]
}

function noteLength(bar,tick) {
  let length=1
  while(bar[tick+length]==='.') length++
  return length
}

// Vary the accompaniment as well as the tune. The different sections take
// turns occupying the centre of the mix instead of all doubling the lead.
const settings=[
  'air','wood','ambush','iron','iron','iron','sea','sea','night','radio','air',
  'wood','ice','ice','iron','sea','wood','radio','sea','air','iron','air'
]

// Each cue has local time. The route theme answers the first two bars, but a
// boss develops its own phrase, shifting register and drum accents by phase.
export function scoreBeat(voice,track,beat,bossTick,step,delay,restart,pressure,phase,part) {
  const boss=bossTick>=0
  part??=boss ? track.boss : track.scenes[0]
  const {ticks,accents}=track
  const {note,lead,rhythm}=part
  const pos=boss ? bossTick : beat
  const bar=Math.floor(pos/ticks),tick=pos%ticks
  const reply=bar%4>=2
  const root=Number(!boss && bar%8>=4 ? track.chords[bar%8] : part.chords[bar%4])
  const bass=root>4 ? root-7 : root
  const accent=accents.includes(tick)
  const energy=boss ? Math.min(1,.76+.12*Math.max(0,phase-1)) : .4+.6*pressure
  const urgent=energy>.67
  const last=tick===ticks-1
  const fill=bar%4===3 && tick>=ticks-2
  const hit=boss && phase>=2 ? part.drive[tick] : rhythm[tick]
  const opening=bar===0 && !boss
  const bowed=lead==='strings' || lead==='spiccato' || lead==='cello'
  const solo=!boss && !reply && (lead==='reed' || lead==='chime')
  const sector=track.scenes.indexOf(part)
  const approach=!boss && sector===track.scenes.length-1
  const combat=boss || approach
  const [callVoice,call,replyVoice,signal,drums]=track.order
  const down=tick===0
  const climax=phase===3
  const charge=phase>=2
  const surge=combat || bar%4===3
  const held=step*ticks
  const base=note(bass)
  const stroke=drums[tick]
  const pan=bar%2 ? .42 : -.42
  const answer=boss ? signal : call
  const lift=bar>=4
  const counter=boss && (charge ? !reply : lift && reply)
  const coda=climax && part.coda
  const theme=coda ? coda[bar%2] : counter ? part.counter[bar%2] :
    !boss && reply ? track.bars[(bar-2+Math.floor(bar/4)*2)%4] : part.bars[bar%2]
  const cell=theme[tick]
  const setting=settings[track.id-1]
  const exposed=!combat && bar%4===0
  const cold=setting==='ice' || setting==='night'
  const heavy=setting==='iron' || setting==='wood'
  const hunt=setting==='ambush'
  const quiet=exposed && !lift && (cold || hunt || solo)
  const steel=heavy && !reply && !charge
  const air=setting==='air' || setting==='sea'
  const swell=quiet ? .48 : combat ? 1 : lift ? .94 : .72

  // Leave the front of each bar to the bass section. Long, overlapping
  // fifths span the intervening beats, with the upper desk moving in reply.
  if(down || restart) {
    voice('basses',base,.28*swell,0,delay,held*.8)
    if(!quiet)voice('tuba',base,(heavy?.38:.26)*swell,.07,delay+.012,held*(charge?.56:.86))
    if(!steel) {
      voice('strings',base,.22*swell,-.68,delay+.025,held*.98)
      voice('strings',note(bass+4),.17*swell,.68,delay+.047,held*.95)
    }
    if(!opening || !solo)voice('tremolo',note(bass+(reply ? 2 : 4)),(cold?.24:.17)*swell,-.37,delay+.018,held*.92)
    if(!quiet && (combat || (bar%2===0 && !cold && !hunt))){
      voice('lowBrass',base,(steel?.42:.31)*swell,.16,delay+.008,held*(charge?.46:.72))
      if(air || reply)voice('horn',base,.25*swell,-.31,delay+.036,step*3.2)
    }
    if((!bar && !quiet) || bar===4 || (charge && bar%2===0)) {
      voice('granDrum',boss ? -3 : 0,boss?.83:.62,0,delay,1.22)
      voice('cymbal',boss ? -5 : -2,boss?.165:.081,.47,delay+.02,1.16)
    }
    if(boss && !bar){
      voice('lowBrass',track.key-12,charge?.32:.52,-.24,delay+.041,held*.83)
      voice('granDrum',-6,.57,.16,delay+step*(charge?1.5:3),.85)
    }
  }

  // Two syncopated strokes under the interception cue. At the airport the
  // second note rises by a fifth, then swaps sides with the diving strings.
  if(hunt && (down || tick===3 || (charge && tick===5))){
    const offset=tick===3 ? (combat ? 4 : 1) : 0
    voice('bowDown',note(bass+offset)-12,.47,tick===3?.46:-.46,delay+.024,.24)
    if(!quiet)voice('stab',note(bass+offset)-5,.36,-pan,delay+step*.48,.21)
  }
  if(cold && !charge && bar%2===0 && tick===ticks-2)
    voice('glass',note(bass+4)+12,.104,.59,delay+.015,.46)
  if(setting==='radio' && (tick===1 || tick===3) && !reply)
    voice('glass',note(bass+(tick===1?0:4)),.155,tick===1?.58:-.58,delay,.12)
  if(steel && tick===accents[1])
    voice('anvil',base-12,setting==='iron'?.16:.076,pan,delay+.01,.25)
  if(air && !opening && (reply || charge) && down)
    voice('tremolo',note(bass+4),.13*swell,.54,delay+.042,held*.8)

  // A legato call over the short bow pulse. Keep the airborne theme intact
  // while the first boss phrase speaks in a darker, lower register.
  if(cell>='1' && cell<='9') {
    const duration=noteLength(theme,tick)
    const pitch=note(Number(cell))
    const section=coda ? 'brass' : counter ? (bowed ? 'brass' : 'strings') :
      boss && reply ? 'horn' : !boss && reply ? track.lead : lead
    const hold=step*duration*(duration>1 ? .97 : .78)
    const level=section==='chime' || section==='reed' ? .13 : .28
    voice(section,pitch,level+(accent?.065:0),.17,delay+.009,hold)
    if((duration>1 && !solo && !exposed) || (accent && combat)){
      voice(section==='strings' || section==='cello' ? 'horn' : 'strings',pitch,.17*swell,-.38,delay+.028,hold)
    }
    if((climax || (boss && lift)) && (accent || duration>1))voice('violins',pitch,climax?.27:.17,.51,delay+.021,hold)
  }
  const respond=boss ? bar%2===0 : approach ? bar%2===1 : !quiet && bar%4===sector%3
  const figure=respond ? answer : boss ? part.answers[bar%2] : null
  if(figure && figure[tick]>='1' && figure[tick]<='9'){
    const instrument=respond ? (boss ? replyVoice : callVoice) : part.instrument
    const level=instrument==='anvil' ? .21 : instrument==='chime' ? .1 : boss?.28:.19
    voice(instrument,note(Number(figure[tick])),level,pan,delay+.019,step*noteLength(figure,tick)*.85)
  }

  // Alternate real down/up bows. Additional offbeats are brought in by
  // incoming fire on the mixer, without restarting the phrase or tempo.
  const pulse=track.pulse[tick]
  const degree=bass+(pulse==='-' ? 0 : Number(pulse)-1)
  if(pulse!=='-' || accent || combat){
    const pitch=note(accent ? bass : degree)
    const bow=tick%2 ? 'bowUp' : 'bowDown'
    voice(bow,pitch-12,(accent?.49:.39)*(air && !combat?.69:1),tick%2?.41:-.43,delay,step*.72)
    if((accent || hit==='K') && !hunt && !cold)voice('spiccato',pitch,.095*swell,.39,delay+.008,step*.68)
    if(!solo && (charge || (surge && accent) || last)) {
      voice('pursuit',note(last ? bass-1 : bass)-12,charge?.31:.25,-.42,delay+step*.5,step*.46)
    }
  }
  if(!down && (accent || hit==='K')){
    voice('basses',base,.28,.05,delay,step*1.05)
    if(combat && (accent || charge))voice('stab',base,.32,pan,delay+.006,step*1.05)
  }
  if(down || (surge && accent))voice('timpani',base+5,(down?.51:.33)*swell,-.12,delay,step*2.8)
  if(hit==='K' || (charge && last))voice('drum',tick ? -1 : -4,(down?.48:.34)*swell,0,delay,step*2.1)
  if(hit==='T' || (boss && down))voice('toms',down ? -5 : 0,.45,-.24,delay+.017,.38)
  if(!down && !quiet && (accent || (charge && hit==='K')))voice('granDrum',3,.42*swell,.15,delay+.011,.55)
  if((charge && (tick===1 || last)) || (surge && tick===ticks-2)){
    voice('toms',last?2:-4,last?.38:.31,.31,delay+step*.5,.32)
  }
  if(last && (fill || charge || (urgent && bar%2===1))){
    voice('roll',12*Math.log2(.2/step),.47,.19,delay,step)
  } else if(stroke==='L' || stroke==='R'){
    voice('field',stroke==='L'?-2:-1,combat?.34:.24,stroke==='L'?-.27:.24,delay+.005,.26)
  } else if(hit==='S' || fill){
    voice('snare',fill ? -1 : -3,.18+.08*energy,.32,delay,.19)
  } else if(stroke!=='-' && surge){
    voice('snare',-2,.13,.19,delay+step*.47,.12)
  }
}
