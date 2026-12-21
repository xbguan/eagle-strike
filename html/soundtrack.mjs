import { arrangements } from './arrangements.mjs'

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
  piece('麦浪序曲',5,100,'3/4','major','strings','16451345',
    '3.5.8. 9..865 4.6.5. 2....-',
    '明亮三拍让弦乐随麦浪起伏，抬高八度后缓缓回落。'),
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
  const root=Number((!boss && bar%8>=4 ? track.chords : part.chords)[bar%4])
  const bass=root>4 ? root-7 : root
  const accent=accents.includes(tick)
  const energy=boss ? Math.min(1,.76+.12*Math.max(0,phase-1)) : .4+.6*pressure
  const urgent=energy>.67
  const last=tick===ticks-1
  const fill=bar%4===3 && tick>=ticks-2
  const remaining=step*(ticks-tick)
  const hit=boss && phase>=2 ? part.drive[tick] : rhythm[tick]
  const opening=bar===0 && !boss
  const bowed=lead==='strings' || lead==='spiccato' || lead==='cello'
  const solo=!boss && !reply && (lead==='reed' || lead==='chime')
  const weight=solo ? .68+.28*energy : opening && !urgent ? .8 : 1
  const push=boss ? phase>=2 : urgent
  // Schedule the theme first, ahead of any optional layers at the voice limit.
  const counter=boss && phase>=2 && !reply
  const coda=boss && phase>=3 && part.coda
  const theme=coda ? coda[bar%2] : counter ? part.counter[bar%2] : !boss && reply ? track.bars[(bar-2+Math.floor(bar/4)*2)%4] : part.bars[bar%2]
  const cell=theme[tick]
  if(cell>='1' && cell<='9') {
    const duration=noteLength(theme,tick)
    const degree=Number(cell)+(boss && reply && tick && !coda ? 2 : 0)
    const section=coda ? 'brass' : counter ? (bowed ? 'brass' : 'strings') :
      boss && reply ? (lead==='horn' || lead==='lowBrass' ? 'brass' : 'horn') :
      !boss && reply ? track.lead : lead
    const pitch=note(degree)
    const level=section==='spiccato' ? .35 : section==='cello' ? .29 : .26
    const hold=step*duration*(section==='chime' ? 1.25 : urgent ? .61 : .81)
    voice(section,pitch,level+(accent ? .06 : 0),counter ? -.16 : .12,delay,hold)
    if(boss && phase>=3) voice('strings',pitch+12,.19,-.35,delay+.008,step*duration*.61)
    else if(boss && accent && !bowed) voice(counter ? lead : 'strings',pitch,.16,-.28,delay+.016,hold)
  }
  // The pulse must be audible through a busy engine without masking warnings.
  if(hit==='K') voice('drum',tick ? 1 : -2,weight*((accent ? .41 : .22)+.21*energy),0,delay,step*1.5)
  if(hit==='T' || (boss && !tick && bar%2===0)) voice('toms',tick ? 2 : -3,(tick ? .24 : .34)+.17*energy,-.25,delay,.25)
  if(push && last && (boss || bar%2===1)) {
    voice('roll',12*Math.log2(.2/step),.47,.19,delay,step)
  } else if(hit==='S' || fill || (urgent && last && hit==='-')) {
    voice('snare',fill ? 2 : 0,.23+.17*energy,.32,delay,.15)
  }
  if(!tick && !(boss && !bar && phase<2) && !solo && (!opening || !bowed) && (bar%4===0 || boss && reply && bar%2===0)) {
    voice('cymbal',boss ? -3 : 1,boss ? .2 : .092,.35,delay,.98)
  }
  if(!tick || restart) {
    // Stagger the first chord so a bow pickup or a solo call can speak alone.
    const spread=opening ? step*(lead==='spiccato' ? .64 : lead==='strings' ? .12 : .34) : .012
    const hold=urgent ? step*2.2 : remaining-spread
    voice('strings',note(bass),.144,-.56,delay+spread,hold)
    if(!urgent) voice('strings',note(bass+2),.113,.55,delay+spread+.018,hold)
    if(boss && phase>=2) voice(bowed ? 'brass' : 'horn',note(bass+4),.23,.24,delay+.015,step*1.5)
  }
  // Bow strokes follow the local meter. Accents and off-beat answers trade
  // sides, leaving space in quieter bars and closing up during heavy fire.
  const pulse=track.pulse[tick]
  const degree=bass+(pulse==='-' ? 0 : Number(pulse)-1)
  if(accent || hit==='K') {
    voice('basses',note(bass),(tick ? .23 : .34)+.08*energy,-.08,delay,step*(tick ? .9 : 1.6))
  }
  // Trade a short bow for the boss instrument instead of stacking sources.
  // Let the warning signal speak first and alternate the answer across the field.
  const answer=boss && part.answers[bar%2]
  if(answer && answer[tick]>='1' && answer[tick]<='9') {
    const instrument=part.instrument
    const level=instrument==='anvil' ? .40 : instrument==='glass' || instrument==='chime' ? .20 : .31
    const hold=step*noteLength(answer,tick)*.84
    voice(instrument,note(Number(answer[tick])),level,bar%2 ? .43 : -.43,delay+step*.12,hold)
  } else if(pulse!=='-' && (!solo || urgent || !accent)) {
    voice('spiccato',note(degree)-12,weight*(accent ? .36 : .19+.1*energy),tick%2 ? .28 : -.32,delay,step*.59)
  }
  if((urgent && accent) || (push && (tick%2===1 || last))) {
    voice('spiccato',note(last ? bass-1 : degree),push ? .198 : .136,.38,delay+step*.5,step*.4)
    if(phase>=3 && last) voice('toms',6,.24,.22,delay+step*.5,.22)
  }
}
