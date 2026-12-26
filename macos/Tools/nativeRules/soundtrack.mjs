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
  piece('河谷晨号',0,108,'4/4','minor','brass','16371465',
    '1..35.8. 6.535... 3..57.9. 8.5.2...',
    '低空越过河谷，圆号从主音跃上五度，远处弦乐接住桥头的长音。'),
  piece('松梢急信',-2,114,'6/8','dorian','strings','14714325',
    '5.318. 6..453 2.475. 3..2.1',
    '双拍摇曳的短弓模仿松梢摆动，高低声部交接护航信号。'),
  piece('麦田伏击',-2,130,'6/8','phrygian','horn','12151645',
    '1..-21 5.2-1. 6.5-31 5.-78.',
    '贴地低弦以半音警讯回答远处的号角，在跑道前收束成双尾截击机的俯冲。'),
  piece('启闸时分',-4,119,'7/8','phrygian','cello','12147621',
    '1.215.. 4.321.. 7.525.4 2..21..',
    '闸门按两短一长的七拍开合，大提琴用小二度反复顶住逆流。'),
  piece('煤火进行曲',-5,126,'4/4','harmonic','brass','16451465',
    '1.15-3.5 6..41... 4.43-2.4 5.7.8...',
    '铜管的同音重击间留出半拍空隙，让煤场汽锤一落一停。'),
  piece('铁轨追逐',2,136,'5/4','minor','cello','13761545',
    '1.355.3135 7.535.3.21 7.257.2.45 6.531..2..',
    '五拍分为两拍、两拍和一拍，低弦反复跳进模拟铁轮过接缝。'),
  piece('雾笛问答',-3,89,'6/8','dorian','brass','17341471',
    '1...5. 7.5..- 3...8. 6.4..-',
    '低音号角在河雾中拉长，两段短休止留出远处信标的回响。'),
  piece('双湾逐浪',3,117,'9/8','mixolydian','strings','14715471',
    '5..5389.. 8.65..4.. 7..7524.2 3.51....-',
    '九拍分成三组，连续上扬的弦乐越过两道湾口再落回海面。'),
  piece('港灯小夜曲',-1,93,'3/4','minor','strings','16374651',
    '8...75 6.3.1. 5...32 7..5..',
    '小调三拍从高音下行，码头灯火在长短交替的弦乐间逐次远去。'),
  piece('礁石脉冲',1,128,'7/8','dorian','cello','17431547',
    '1-151-3 2-275.. 4-464-8 5.3.21.',
    '七拍低弦断奏留下两个短空隙，像礁石电台隔水发来的脉冲。'),
  piece('风墙之内',-4,137,'6/8','harmonic','brass','15642145',
    '1.3587 5.2752 6.4686 4.321.',
    '六拍急速分解和弦夹着升导音，铜管在暴雨里冲向风眼。'),
  piece('白桦踏雪',-2,96,'4/4','dorian','cello','14371425',
    '1.3.-5.3 4.6.-8.. 5.3.-2.3 7...2...',
    '低弦每两步停顿一次，像巡逻队在积雪上压出的脚印。'),
  piece('冰下微光',4,84,'6/8','lydian','strings','12512351',
    '3..45. 6.92.. 5..87. 3...1.',
    '弦乐在升四级上停留，开阔的高音与低音倒影隔着冰面应答。'),
  piece('越过山口',0,112,'3/4','harmonic','brass','14651345',
    '5.18.. 6.42.. 3.58.6 5.7.9.',
    '山口的三拍圆号先跳进再回落，第二遍由高弦抬升山脊线。'),
  piece('午夜齿轮',-5,106,'5/4','phrygian','strings','12174621',
    '8...521.2. 4...212... 5...81..5. 7..54.2...',
    '夜城五拍先响一记长音，再以半音摩擦接上列车的轮轴节奏。'),
  piece('渡船的回音',2,120,'6/8','minor','strings','13641765',
    '3.15.3 5.78.. 6.35.4 4..21.',
    '两组三连音型轮流划动，弦乐在渡船起伏间递交旋律。'),
  piece('穹顶之下',-1,125,'4/4','harmonic','brass','14652145',
    '5..18.75 4.6..42. 3..56.84 7.5..2..',
    '铜管切分跨过街角，拱廊里的短句在市场穹顶下扩成和声。'),
  piece('静默频带',-3,132,'7/8','minor','cello','16347145',
    '1-35.-1 6-35.61 3-57.-3 4.2.1..',
    '七拍中的断音像林间失联的讯号，低弦留下间隙再重新接通。'),
  piece('迎风舰列',-4,122,'4/4','mixolydian','brass','17451347',
    '1..5-8.5 7..42... 4..6-8.6 5.2.5...',
    '强拍号令和低七级应答轮换，描出船队沿海岸并排行进的步伐。'),
  piece('云上长弧',5,107,'9/8','lydian','strings','15261451',
    '1..5..9.. 7.58..5.. 2..4..6.9 8..65.3..',
    '九拍长线越过云海，明亮的升四级让高弦在编队上方停悬。'),
  piece('拂晓集结',1,134,'5/4','dorian','cello','14731645',
    '1.531.8..5 4.642.6..4 7.275.9..7 3.58.53...',
    '五拍低弦逐层堆起，末拍抢先进入下一小节，推动机场集结。'),
  piece('归航的天光',0,142,'4/4','major','brass','16452651',
    '1..35.8. 9.8.653. 4..68.94 5.7.8...',
    '开篇河谷号角改用大调与更快的行进节拍，归航时重现同一轮廓。')
]

// Keep the original four-bar theme as an answer to each sector's opening call.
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
      voice('lowBrass',base,(steel?.46:.32)*swell,.16,delay+.008,step*(boss && !charge ? 4 : 2.5))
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
    voice('violins',note(bass+2),.15*swell,.54,delay+.042,held*.8)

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
    if((accent || hit==='K') && !hunt && !cold)voice('spiccato',pitch,.15*swell,.39,delay+.008,step*.68)
    if(!solo && (surge || tick%2 || accent)) {
      voice('pursuit',note(last ? bass-1 : tick%2 ? bass+4 : bass),charge?.39:.32,-.42,delay+step*.5,step*.42)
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
