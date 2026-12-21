import { sectorAt } from './campaign.mjs'
import { soundtrack, previewPart, scoreBeat } from './soundtrack.mjs'

const tau = Math.PI * 2
const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
const cooldown = {fire:.055,hit:.055,explode:.073,chain:.12,pass:.85,power:.15,
  laser:.42,wing:.12,tail:.14,flame:.16}
const supportGain = {laser:.36,wing:.24,tail:.32,flame:.34}
const salvoGain = {tracer:.12,shell:.175,flak:.14,burst:.148,sweep:.215}
const salvoGap = {tracer:.19,shell:.32,flak:.25}
const armored = new Set(['tank','fort','boat','boss'])

// Render mono clips once. A 16 kHz upper band keeps the initial synthesis lightweight.
function makeClips(context) {
  function render(duration, sample) {
    const rate = Math.min(32000,context.sampleRate)
    const buffer = context.createBuffer(1, Math.round(rate * duration), rate)
    const data = buffer.getChannelData(0)
    const alpha = 1 - Math.exp(-6200 / rate)
    let low = 0, rumble = 0
    for (let i = 0; i < data.length; i++) {
      const noise = Math.random() * 2 - 1
      low += (noise - low) * alpha
      rumble += (low - rumble) * alpha * .094
      data[i] = clamp(sample(i / rate, low, noise, rumble), -1, 1)
    }
    return buffer
  }

  // Bake asymmetric early reflections into the short instruments once.
  function hall(duration,sample) {
    const buffer=render(duration,sample)
    const data=buffer.getChannelData(0)
    for(const lag of [.023,.041,.067,.103,.149]) {
      const offset=Math.round(lag*buffer.sampleRate)
      for(let i=offset;i<data.length;i++) data[i]+=.176*data[i-offset]
    }
    for(let i=0;i<data.length;i++) data[i]*=Math.min(1,(data.length-i)/1300)
    return buffer
  }

  function impact(duration, base, drop, grit) {
    return render(duration, (t, noise) => {
      const progress = t / duration
      const envelope = Math.min(1, t * 320) * (1 - progress) ** 3
      const phase = tau * (base * t + drop * (1 - Math.exp(-13 * t)))
      return envelope * (.42 * Math.sin(phase) + grit * noise)
    })
  }

  function notes(frequencies, beat) {
    return render(beat * frequencies.length + .35, t => {
      let mix = 0
      for (let index=0; index<frequencies.length; index++) {
        const age = t - index * beat
        if (age < 0) break
        const phase = age * frequencies[index] * tau
        const envelope = Math.min(age * 140, 1) * Math.exp(-age * 9)
        mix += envelope * (.44 * Math.sin(phase) + .09 * Math.sin(phase * 2))
      }
      return mix*Math.min(1,(beat*frequencies.length+.35-t)*25)
    })
  }

  // Precompute a bowed or blown waveform, then record a section with
  // staggered entrances, independent tuning and vibrato into one sample.
  function section(duration,fundamental,partials,rise,decay,brass=false) {
    const table=new Float32Array(2048)
    for(let i=0;i<table.length;i++) {
      for(let n=0;n<partials.length;n++) {
        table[i]+=partials[n]*Math.sin(tau*i*(n+1)/table.length+n*.74)
      }
    }
    const players=brass ? 4 : 7
    const phase=Array.from({length:players},(_,i)=>i*.382)
    const rate=Math.min(32000,context.sampleRate)
    const vibrato=Float32Array.from({length:1024},(_,i)=>Math.sin(tau*i/1024)*.0036)
    return hall(duration,(t,mid)=>{
      let mix=0
      for(let i=0;i<players;i++) {
        const age=t-i*rise*.071
        if(age<=0) continue
        const bend=vibrato[Math.floor((4450+i*233)*age+i*326)&1023]
        const tuning=1+(i-(players-1)*.5)*(brass ? .003 : .0037)
        phase[i]+=fundamental*(tuning+bend)/rate
        mix+=table[Math.floor(phase[i]*2048)&2047]*Math.min(1,age/rise)
      }
      const noise=mid*(brass ? .028 : .12)*Math.min(1,t*80)
      return (mix/Math.sqrt(players)+noise)*(.92+.08*Math.sin(9*t))*Math.exp(-decay*t)
    })
  }
  const bow=[.29,.22,.15,.078,.096,.082,.046,.059,.072,.052,.042,.039,.022,.029,.023,.018]
  const lowBow=[.31,.24,.19,.105,.133,.099,.06,.052,.043,.042,.052,.033,.029,.038,.024,.022,.016,.013]
  return {
    reed:hall(1.8,(t,mid)=>{
      const a=tau*220*t+.13*Math.sin(tau*5.3*t)
      const air=.09*mid*Math.exp(-15*t)
      const tone=.34*Math.sin(a)+.074*Math.sin(2*a)+.19*Math.sin(3*a)+.076*Math.sin(5*a)+.026*Math.sin(7*a)
      return Math.min(1,t*43)*(tone+air)*Math.exp(-.46*t)
    }),
    chime:hall(1.4,t=>{
      const a=tau*440*t
      return Math.min(1,t*440)*(.46*Math.sin(a)*Math.exp(-3.5*t)+
        (.27*Math.sin(a*2.006)+.19*Math.sin(a*3.98)+.12*Math.sin(a*5.46))*Math.exp(-14*t))
    }),
    // The disc, airship and walker share these pre-rendered samples with
    // related encounters. No waveform synthesis on the game clock.
    glass:hall(.63,t=>{
      const a=tau*220*t+.42*Math.sin(tau*6*t)
      const ring=.35*Math.sin(a)+.24*Math.sin(a*2.004)+.1*Math.sin(a*3.003)
      return Math.min(1,t*110)*ring*Math.exp(-5.2*t)
    }),
    lowBrass:section(1.42,110,[.41,.33,.25,.19,.15,.11,.06,.045,.03,.02],.036,.73,true),
    anvil:hall(.35,(t,mid,noise)=>{
      const a=tau*220*t
      const clang=.36*Math.sin(a)+.27*Math.sin(2.77*a)+.19*Math.sin(5.33*a)
      const mallet=(.72*mid+.28*noise)*Math.exp(-76*t)
      return Math.min(1,t*920)*(clang*Math.exp(-17*t)+mallet)
    }),
    brass:section(2.9,220,[.32,.235,.2,.15,.13,.094,.065,.043,.025,.014],.046,.21,true),
    horn:section(2.3,220,[.34,.26,.18,.12,.064,.046,.019],.055,.23,true),
    strings:section(4.2,220,bow,.073,.062),
    cello:section(1.9,110,lowBow,.052,.48),
    basses:section(1.45,55,[.29,.34,.18,.18,.08,.12,.062,.086,.048,.042,.02,.034],.024,1.5),
    spiccato:section(.55,220,lowBow,.014,6.9),
    // Three tightening strokes in one buffer leave room for alarms and flak.
    roll:hall(.28,(t,mid,noise)=>{
      const stroke=t<.079 ? 0 : t<.146 ? 1 : 2
      const age=t-(stroke===0 ? 0 : stroke===1 ? .079 : .146)
      const wire=(.28*noise+.69*mid)*Math.exp(-31*age)
      const skin=.53*Math.sin(tau*(179*age+.23*(1-Math.exp(-140*age))))*Math.exp(-36*age)
      return (.46+.25*stroke)*Math.min(1,age*1300)*(wire+skin)
    }),
    toms:hall(.87,(t,mid,noise,bass)=>{
      const a=tau*(102*t+.33*(1-Math.exp(-47*t)))
      const shell=.55*Math.sin(a)+.24*Math.sin(a*1.52)+.12*Math.sin(a*2.18)
      const stick=(.57*mid+.085*noise)*Math.exp(-51*t)
      return Math.min(1,t*840)*(stick+shell*Math.exp(-8*t)+1.4*bass*Math.exp(-16*t))
    }),
    drum:hall(1.1,(t,mid,noise,bass)=>{
      const a=tau*(56*t+.57*(1-Math.exp(-25*t)))
      const skin=.55*Math.sin(a)+.25*Math.sin(1.51*a)+.15*Math.sin(1.96*a)+.16*Math.sin(2.67*a)
      return Math.min(1,t*260)*(skin*Math.exp(-4.5*t)+(.46*mid+2.7*bass)*Math.exp(-16*t))
    }),
    cymbal:render(1.85,(t,mid,noise)=>{
      const shimmer=.56+.12*Math.sin(37*t)+.08*Math.sin(53*t)
      return Math.min(1,t*240)*Math.exp(-2.5*t)*shimmer*(noise-mid)
    }),
    snare: hall(.39,(t,mid,noise)=> {
      const rattle = (.24*noise+.52*mid)*Math.exp(-17*t)+.13*mid*Math.exp(-45*Math.abs(t-.023))
      return Math.min(1,t*1200)*(rattle+.42*Math.exp(-28*t)*Math.sin(tau*(183*t+.37*(1-Math.exp(-80*t)))))
    }),
    // Prop wash rises in pitch as an aircraft approaches, then falls away.
    pass: render(.86,(t,mid,noise,bass)=>{
      const phase = tau*(155*t-56*t*t)
      const near = Math.sin(Math.PI*t/.86)**3
      return near*(.33*Math.sin(phase)+.16*Math.sin(phase*3)+mid*.52+bass*.68)
    }),
    wind: render(5,(t,mid,noise,bass)=>{
      const gust=.65+.21*Math.sin(tau*t/5)+.14*Math.sin(6*Math.PI*t/5)
      return gust*(mid*.31+bass*1.65)
    }),
    rain: render(2,(t,mid,noise,bass)=>{
      const spray=.7+.23*Math.cos(3*Math.PI*t)
      return spray*(.17*(noise-mid)+mid*.47+1.1*bass)
    }),
    wash: render(3,(t,mid,noise,bass)=>{
      const crest=.46+.31*Math.sin(tau*t/3)+.23*Math.cos(tau*t)
      return crest*(mid*.33+2.4*bass)
    }),
    splash: render(1.25,(t,mid,noise,bass)=>{
      const crest=Math.min(1,18*t)*(1-t/1.25)**2
      const drops=.6+.4*Math.sin(t*97)*Math.sin(t*231)
      return crest*(2.9*bass+mid*drops+.12*noise*drops+.21*Math.sin(tau*(124*t-40*t*t)))
    }),
    armor: render(.29,(t,mid,noise)=>{
      const phase=tau*792*t
      const ring=Math.sin(phase)+.48*Math.sin(phase*1.67)+.27*Math.sin(phase*3.42)
      return .25*ring*Math.exp(-19*t)+(.35*noise+.42*mid)*Math.exp(-70*t)
    }),
    power: notes([330,494,660,988,1320],.054),
    chain: impact(.82,76,5,1.36),
    cannon: impact(.33,94,10,.87),
    // A single distant report per muzzle event, never one per projectile.
    tracer: render(.105,(t,mid,noise)=>{
      const age=t<.045 ? t : t-.045
      const snap=Math.min(1,age*1300)*Math.exp(-92*age)*(t<.045 ? 1 : .62)
      return snap*(.31*Math.sin(tau*318*age)+.64*mid+.22*(noise-mid))
    }),
    // Each burst event is one actual shot. No scheduled or baked repeats.
    burst: render(.094,(t,mid,noise)=>{
      const crack=(.56*mid+.27*noise)*Math.exp(-84*t)
      const body=.42*Math.sin(tau*(201*t+1.34*(1-Math.exp(-93*t))))
      return Math.min(1,t*1300)*(crack+body*Math.exp(-47*t))*(1-t/.094)
    }),
    sweep: render(.31,(t,mid,noise,bass)=>{
      const report=(.49*Math.sin(tau*(107*t+1.8*(1-Math.exp(-76*t))))+mid+.16*noise)*Math.exp(-30*t)
      const rush=Math.sin(Math.PI*t/.31)**2
      const air=.52*mid+.7*bass+.105*Math.sin(tau*(456*t-318*t*t))
      return Math.min(1,t*850)*report+air*rush
    }),
    shell: render(.285,(t,mid,noise,bass)=>{
      const pressure=tau*(68*t+2.9*(1-Math.exp(-45*t)))
      const body=.5*Math.sin(pressure)+1.24*bass
      return Math.min(1,t*580)*(body*Math.exp(-17*t)+(.49*mid+.13*noise)*Math.exp(-104*t))
    }),
    flak: render(.178,(t,mid,noise,bass)=>{
      const age=t<.031 ? t : t-.031
      const crack=Math.min(1,age*850)*Math.exp(-62*age)
      const roll=Math.min(1,t*330)*Math.exp(-28*t)
      return crack*(.24*noise+.72*mid)+roll*(.34*Math.sin(tau*162*t)+.93*bass)
    }),
    sight: render(.32,(t,mid)=>{
      const age=t<.118 ? t : t-.118
      const snap=Math.min(1,age*620)*Math.exp(-31*age)
      const ratchet=t<.118 ? 610 : 910
      return snap*(.48*Math.sin(tau*ratchet*age)+.5*mid)
    }),
    siege: impact(.46,59,8,1.29),
    laser: render(.38,t=>{
      const phase=tau*(256*t+93*(1-Math.exp(-19*t)))
      const pulse=Math.min(1,t*260)*Math.exp(-8*t)*(1-t/.38)
      return pulse*(.53*Math.sin(phase)+.21*Math.sin(phase*1.016)+.09*Math.sin(phase*2))
    }),
    // Two light strikes baked into one voice for a paired wing volley.
    wing: render(.072,(t,mid,noise)=>{
      const age=t<.036 ? t : t-.036
      const pulse=Math.sin(Math.PI*Math.min(1,age/.036))**2
      return pulse*(.35*Math.sin(tau*age*473)+.33*noise+mid)
    }),
    tail: impact(.24,127,14,1.24),
    flame: render(.29,(t,mid,noise,bass)=>{
      const flare=Math.min(1,t*55)*(1-t/.29)**1.5
      return flare*(bass*2.5+mid*(.76+.22*Math.sin(91*t))+.17*noise)
    }),
    rocket: render(.49,(t,mid,noise,bass)=>{
      const plume=Math.min(1,t*100)*Math.exp(-9*t)
      return plume*(mid*1.1+noise*.2+bass+Math.sin(tau*(264*t+320*t*t))*.14)
    }),
    missile: render(.72,(t,mid,noise,bass)=>{
      const exhaust=Math.min(1,t*70)*(1-t/.72)**1.6
      const ignition=Math.exp(-32*t)*Math.sin(tau*(154*t-440*t*t))
      return .58*ignition+exhaust*(1.26*mid+.23*noise+1.43*bass+.14*Math.sin(tau*(198*t+530*t*t)))
    }),
    engine: render(1, (t, noise) => {
      const phase = tau * (47 * t + .09 * Math.sin(tau * t))
      const blades = .55 + .38 * Math.sin(phase)
      return .32 * Math.sin(phase) + blades * (.32 * Math.sin(phase * 2) + .52 * noise)
    }),
    throttle: render(2,(t,mid,noise,bass)=>{
      const a=tau*47*t+.43*Math.sin(tau*t)
      return (.6+.32*Math.sin(a))*(.26*Math.sin(a*3)+.18*Math.sin(a*5)+.38*mid+.74*bass)
    }),
    misfire: render(3,(t,mid,noise,bass)=>{
      const cycle=(t*7+.11*Math.sin(tau*4*t/3))%1
      const knock=Math.min(1,cycle*75)*Math.exp(-10*cycle)*(.58+.34*Math.cos(tau*5*t/3))
      return knock*(.42*Math.sin(tau*175*t)+mid+1.7*bass)
    }),
    fire: render(.5, (t, mid, noise) => .38*Math.sin(tau*136*t)+mid*.84+noise*.24),
    hit: render(.5, (t, noise) => .21 * Math.sin(tau * 640 * t) + noise),
    explode: impact(.78, 57, 6, 1.1),
    hurt: impact(.42, 106, 13, .85),
    bomb: impact(.48, 205, 24, .18),
    blast: impact(1.38, 39, 7, 1.2),
    thunder: render(2.7,(t,mid,noise,bass)=>{
      const roll=.55+.29*Math.sin(15*t)+.16*Math.sin(7*t)
      return Math.min(1,82*t)*(1-t/2.7)**2*roll*(bass*6+.26*Math.sin(tau*(56*t-3*t*t)))
    }),
    whistle: render(1.65,t=>{
      const a=tau*(186*t+2*Math.sin(6*t))
      return Math.min(1,9*t)*Math.min(1,(1.65-t)*3)*(.28*Math.sin(a)+.16*Math.sin(1.49*a)+.08*Math.sin(2*a))
    }),
    signal: notes([830, 554], .075),
    pickup: notes([660, 990], .075)
  }
}

export function createSound() {
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
  let context
  let clips
  let output
  let enabled = false
  let paused = false
  const loops = {}
  const active = new Set()
  const playingNotes=new Map()
  let part, resumeBeat=0, battleLoad=0, survival=false
  const last = {}
  let track=soundtrack[0]
  let musicLevel, effectsLevel
  let wind=.076, nextBeat=-1, beatTime=0, finished=false
  let pressure=0, phase=0, scorePhase=0
  let mission={}, moving=0, lastEngineTime=-1, lastPassId=0, previousAuxiliary=0
  let music
  const scoreTypes=new Set(['basses','brass','strings','drum','snare','roll','cello','cymbal','horn','toms','spiccato','reed','chime','glass','lowBrass','anvil'])

  // All voices share one master bus. Limit overlapping sources during chain reactions.
  function channel(source,level,position,bus) {
    const gain=context.createGain()
    const pan=context.createStereoPanner?.()
    gain.gain.value=level
    source.connect(gain)
    if (pan) {
      pan.pan.value=position
      gain.connect(pan)
      pan.connect(bus)
    } else gain.connect(bus)
    return {source,gain,pan}
  }

  function voice(type,pitch,level,position=0,delay=0,hold=0,cue=false) {
    const score=scoreTypes.has(type) && !cue
    // Leave four slots for both flanks and a locked pair during explosions.
    const priority=type==='sweep' || type==='sight' || type==='siege' || type==='missile'
    if (score ? playingNotes.size>=24 : !cue && active.size>=(priority ? 32 : 28)) return
    const source=context.createBufferSource()
    const {gain,pan}=channel(source,level,position,score ? music : effectsLevel)
    source.buffer=clips[type]
    source.playbackRate.value=2**(pitch/12)
    const start=context.currentTime+delay
    if (type==='pass' && pan) {
      pan.pan.setValueAtTime(position*.28,start)
      pan.pan.linearRampToValueAtTime(position,start+.66)
    } else if (type==='sweep' && pan) {
      pan.pan.setValueAtTime(position,start)
      pan.pan.linearRampToValueAtTime(position*.62,start+.28)
    }
    if (score) playingNotes.set(source,gain.gain)
    else active.add(source)
    source.onended=()=>{
      if (score) playingNotes.delete(source)
      else active.delete(source)
      source.disconnect()
      gain.disconnect()
      pan?.disconnect()
    }
    source.start(start)
    if (hold) {
      const sustained=type==='strings' || type==='brass' || type==='horn' || type==='lowBrass' || type==='cello' || type==='reed'
      const tail=score ? (sustained ? .15 : .054) : .19
      const length=Math.min(hold+tail,source.buffer.duration/source.playbackRate.value)
      gain.gain.setValueAtTime(level,start+Math.max(0,length-tail))
      gain.gain.linearRampToValueAtTime(0,start+length)
      source.stop(start+length)
    }
  }

  function init() {
    context=new Audio()
    output=context.createGain()
    output.gain.value=0
    music=context.createGain()
    musicLevel=context.createGain()
    effectsLevel=context.createGain()
    // A short, dark stereo room shared by the orchestra. The dry signal
    // and effects stay separate so warnings never acquire a reverb tail.
    if(context.createConvolver) {
      const room=context.createConvolver()
      const rate=context.sampleRate
      const wet=.017*Math.sqrt(32000/rate)
      const impulse=context.createBuffer(2,Math.round(rate*.86),rate)
      for(let side=0;side<2;side++) {
        const data=impulse.getChannelData(side)
        let reflected=0
        for(let i=Math.round(.026*rate);i<data.length;i++) {
          reflected+=.28*(Math.random()*2-1-reflected)
          data[i]=reflected*Math.exp(-7.4*i/rate)*wet
        }
      }
      room.normalize=false
      room.buffer=impulse
      music.connect(room)
      room.connect(musicLevel)
    }
    music.connect(musicLevel)
    musicLevel.connect(output)
    effectsLevel.connect(output)
    // A gentle knee leaves normal levels unchanged and bounds simultaneous blasts.
    if (context.createWaveShaper) {
      const limit=context.createWaveShaper()
      limit.curve=Float32Array.from({length:2049},(_,i)=>.88*Math.tanh((i/1024-1)/.88))
      output.connect(limit)
      limit.connect(context.destination)
    } else output.connect(context.destination)
    clips=makeClips(context)
    for (const type of ['engine','throttle','misfire','fire','hit','wind','wash','rain']) {
      const source=context.createBufferSource()
      source.buffer=clips[type]
      source.loop=true
      loops[type]=channel(source,0,type==='rain' ? .29 : type==='wash' ? -.35 : 0,effectsLevel)
      source.start()
    }
  }

  function releaseNotes(now,fade=.018) {
    for (const [source,gain] of playingNotes) {
      if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now)
      else gain.cancelScheduledValues(now)
      gain.setTargetAtTime(0,now,fade)
      source.stop(now+fade*5)
    }
    playingNotes.clear()
  }

  function quiet(cancel) {
    const now=context.currentTime
    for (const {gain} of Object.values(loops)) {
      gain.gain.cancelScheduledValues(now)
      gain.gain.setTargetAtTime(0,now,cancel ? .006 : .08)
    }
    music.gain.cancelScheduledValues(now)
    music.gain.setTargetAtTime(0,now,cancel ? .006 : .09)
    if (cancel) {
      // The audio clock runs while paused. Keep the local musical position.
      if (nextBeat>=0) resumeBeat=Math.max(0,nextBeat-(beatTime-now>30/(part?.bpm || track.bpm) ? 1 : 0))
      nextBeat=-1
      releaseNotes(now)
      for (const source of active) source.stop(now+.025)
    }
  }

  function sync() {
    if (!context) return
    const now=context.currentTime
    if (enabled && !paused) {
      context.resume().catch(()=>{})
      output.gain.setTargetAtTime(.56,now,.015)
      if (!finished) music.gain.setTargetAtTime(1,now,.012)
      lastEngineTime=-1
    } else {
      output.gain.setTargetAtTime(0,now,.006)
      quiet(true)
    }
  }

  function play(type,size=0,event={},game) {
    if (type==='jet') {
      if (enabled && !paused && !finished) voice('flame',-10,.49,clamp(event.x*1.75/(game?.width || 1200),-.86,.86))
      return
    }
    if (type==='crash') type=event.ground ? 'explode' : 'splash'
    // Laser fires once per beam. Other supports report one hit per target.
    if (type==='hit' && event.weapon!=='laser' && supportGain[event.weapon]) type=event.weapon
    if (!enabled || paused || finished) return
    const now=context.currentTime
    if ((type==='signal' || type==='sight' || type==='boss') && effectsLevel.gain.value>0) {
      music.gain.cancelScheduledValues(now)
      music.gain.setTargetAtTime(.65,now,.012)
      music.gain.setTargetAtTime(1,now+.16,.1)
    }
    if (type==='boss') {
      last.boss=now
      // The new score supplies the entrance fanfare on the music bus.
      voice('signal',-4,.31,0)
      return
    }
    if (type==='win' || type==='lose') {
      const key=track.key
      const win=type==='win'
      finished=true
      quiet(false)
      const call=win ? [0,4,7,12] : [7,3,2,0]
      const spacing=win ? .14 : .23
      voice('drum',win ? 2 : -3,.46,0,0,0,true)
      call.forEach((note,i)=>{
        const final=i===call.length-1
        voice('brass',key+note,.33,.14,i*spacing,final ? 1.25 : spacing,true)
        if (final) {
          voice('strings',key+(win ? 4 : 0),.31,-.46,i*spacing,1.4,true)
          voice('strings',key+7,.27,.49,i*spacing,1.4,true)
          if (win) voice('cymbal',0,.18,-.27,i*spacing,0,true)
        }
      })
      return
    }
    if (type==='explode' && mission.theme==='storm' && event.kind==='flak' && now-(last.thunder ?? -3)>2) {
      last.thunder=now
      voice('thunder',-2,.54,-.23,.18)
    }
    // A locked pair is staggered by 240 ms, inside the ordinary shell cooldown.
    // Both reports follow live guns, so destroying the second one cancels its sound.
    if (type==='salvo') {
      if (event.pattern==='lock') type='siege'
      else if (event.pattern==='missile') type='missile'
      else if (event.pattern==='sweep') {
        const flank=event.x<0 ? 'leftSweep' : 'rightSweep'
        if (now-(last[flank] ?? -1)<.31) return
        last[flank]=now
        type='sweep'
      } else if (event.pattern==='burst') {
        // Collapse simultaneous formation fire, not the next 160 ms shot.
        if (active.size>=24 || now-(last.burst ?? -1)<.08) return
        type='burst'
      } else {
        const weapon=event.weapon
        if (!Object.hasOwn(salvoGap,weapon) || active.size>=24 ||
          now-(last.salvo ?? -1)<.13 || now-(last[weapon] ?? -1)<salvoGap[weapon]) return
        last.salvo=now
        type=weapon
      }
    }
    if (!clips[type]) return
    const gap=cooldown[type]
    if (gap && now-last[type]<gap && (event.kind!=='boss' || supportGain[type])) return
    last[type]=now
    const pan=clamp((event.x ?? 0)*1.75/(game?.width || 1200),-.86,.86)
    const distance=game?.player && event.x!=null && event.y!=null ? Math.hypot(event.x-game.player.x,event.y-game.player.y) : 0
    const level=1/(1+distance*.00086)
    if (type==='sight' || type==='siege') {
      voice(type,0,type==='sight' ? .28 : .31*level,pan)
      return
    }
    if (type==='missile') {
      voice(type,0,.57*level,pan)
      return
    }
    if (salvoGain[type]) {
      const cue=now-(last.signal ?? -1)<.46 || now-(last.hurt ?? -1)<.29 || now-(last.boss ?? -1)<.75
      const pitch=type==='sweep' ? pan*.67 : Math.random()*1.4-.7
      voice(type,pitch,salvoGain[type]*level*(cue ? .28 : 1),pan)
      return
    }
    if (supportGain[type]) {
      voice(type,0,supportGain[type]*level,pan)
      return
    }
    if (type==='hit' || type==='fire') {
      const fire=type==='fire'
      const {gain,pan:stereo}=loops[type]
      stereo?.pan.setTargetAtTime(fire ? pan*.42 : pan,now,.002)
      const volume=gain.gain
      volume.cancelScheduledValues(now)
      volume.setValueAtTime(0,now)
      volume.linearRampToValueAtTime(fire ? .19 : .14*level,now+.002)
      volume.setTargetAtTime(0,now+.003,fire ? .016 : .01)
      if (!fire && now-(last.armor ?? -1)>.15 && armored.has(event.kind)) {
        voice('armor',Math.random()*5-3,.33*level,pan)
        last.armor=now
      }
      return
    }
    if (type==='pass') {
      voice(type,-1,.3,pan<0 ? -.9 : .9)
      return
    }
    if (type==='explode' || type==='blast' || type==='chain') {
      if (type==='chain' && (event.kind==='pod' || event.kind==='missile')) {
        voice('explode',event.kind==='pod' ? 6 : 3,.56*level,pan)
        return
      }
      const large=event.kind==='boss' || type==='blast'
      const water=event.kind==='boat' || event.bossType==='ship' || event.bossType==='carrier' ||
        (type==='blast' && event.ground===false)
      const pitch=type==='explode' ? clamp(2-size*.047,-5,3) : 0
      voice(type,pitch,(large ? .97 : .75)*level,pan)
      if (water) voice('splash',large ? -2 : 3,.78*level,pan,.065)
      if (large || type==='chain') {
        voice('explode',-6,.37*level,-pan*.64,.23)
        voice('blast',-2,.19*level,pan,.47)
      }
      if (large) {
        music.gain.cancelScheduledValues(now)
        music.gain.setTargetAtTime(.78,now,.018)
        music.gain.setTargetAtTime(1,now+.32,.22)
      }
      return
    }
    voice(type,0,type==='hurt' ? .84 : type==='signal' ? .34 : .67,pan*.55)
  }

  return {
    mix(score,effects) {
      if (!context) return
      // Apply saved silence before the first note, then fade live changes.
      if (!part) musicLevel.gain.setValueAtTime(score,context.currentTime)
      else musicLevel.gain.setTargetAtTime(score,context.currentTime,.025)
      effectsLevel.gain.setTargetAtTime(effects,context.currentTime,.025)
    },
    theme(index,operation={}) {
      if (context) quiet(true)
      mission=operation
      track=soundtrack[(mission.id || [1,5,8,12,15,19][index] || 1)-1] || soundtrack[0]
      wind=({storm:.156,alpine:.129,cloud:.114,ice:.102,forest:.057,night:.048,harbor:.062})[mission.theme] ?? .076
      part=null
      resumeBeat=battleLoad=0
      survival=false
      nextBeat=lastEngineTime=-1
      pressure=phase=scorePhase=0
      lastPassId=moving=previousAuxiliary=0
      finished=false
      for (const type in last) delete last[type]
      if (enabled && !paused) music.gain.setTargetAtTime(1,context.currentTime,.012)
    },
    score(time,boss,preview=false) {
      if (!enabled || paused || finished) return
      const now=context.currentTime
      const index=mission.sectors ? sectorAt(mission,time) : 0
      const cue=preview ? previewPart(track,time) : boss ? track.boss : track.scenes[index]
      const finale=cue===track.boss
      const changed=cue!==part || (finale && phase>=2 && phase>scorePhase)
      if (finale) scorePhase=Math.max(scorePhase,phase)
      const restart=changed || nextBeat<0 || now-beatTime>.2
      if (changed) {
        releaseNotes(now,.065)
        part=cue
        nextBeat=0
      }
      if (restart) {
        if (nextBeat<0) nextBeat=resumeBeat
        beatTime=now
      }
      if (beatTime>now+.115) return
      const step=30/part.bpm
      const beat=nextBeat++
      const delay=Math.max(0,beatTime-now)
      beatTime+=step
      const warning=!preview && !survival && !finale && mission.duration-time<=3
      const intensity=preview ? .64 : warning ? 1 : battleLoad
      const untilBoss=mission.duration-time-delay
      // Cut the band on the final pickup, leaving room for the boss warning.
      if (warning && untilBoss<.3) {
        releaseNotes(now,.045)
        if (untilBoss>.12) voice('snare',3,.19,0,delay,.085)
        return
      }
      scoreBeat(voice,track,beat,finale ? beat : -1,step,delay,restart,intensity,phase,part)
      if (warning && untilBoss<1.45 && beat%2) {
        voice('snare',2,.23-.08*untilBoss,-.3,delay+step*.5,.1)
      }
    },
    enable(on) {
      if (on && !context && Audio) {
        try {
          init()
        } catch {
          context?.close().catch(()=>{})
          context=null
        }
      }
      enabled=on && !!context
      sync()
      return enabled
    },
    pause(on) {
      paused=on
      sync()
    },
    engine(bank=0,game) {
      if (!enabled || paused || finished) return
      const now=context.currentTime
      if (now-lastEngineTime<.035) return
      lastEngineTime=now
      const player=game?.player
      const load=clamp(Math.abs(bank)*1.95,0,1)
      const surge=player ? clamp((650-player.y)/600,0,1) : 0
      const speed=1+load*.17+surge*.075+.009*Math.sin(now*5.2)
      moving+=(load-moving)*.32
      const engine=loops.engine
      engine.source.playbackRate.setTargetAtTime(speed,now,.125)
      engine.gain.gain.setTargetAtTime(.157+load*.044,now,.085)
      engine.pan?.pan.setTargetAtTime(-bank*.43,now,.13)
      const damaged=player && player.hp<=2
      const enemies=game?.enemies
      phase=enemies?.find(e=>e.kind==='boss')?.phase || 0
      const threat=clamp((enemies?.length || 0)/8,0,1)
      pressure+=(threat-pressure)*.055
      survival=!!game?.survival
      let incoming=0
      if (game?.shots) for (const shot of game.shots) if (shot.enemy && ++incoming===12) break
      const danger=game?.lock || game?.tactic?.zones?.length ? .8 : 0
      const target=Math.max(threat,incoming/12,danger)
      battleLoad+=(target-battleLoad)*(target>battleLoad ? .18 : .045)
      loops.throttle.source.playbackRate.setTargetAtTime(speed,now,.13)
      loops.throttle.gain.gain.setTargetAtTime(.09*moving+.13*pressure+.06*surge,now,.15)
      loops.misfire.gain.gain.setTargetAtTime(damaged ? .22 : 0,now,.12)
      const storm=mission.theme==='storm'
      loops.wind.pan?.pan.setTargetAtTime(.25*Math.sin(now*.74)-bank*.46,now,.31)
      loops.wind.gain.gain.setTargetAtTime(wind+.13*moving+.06*surge,now,.23)
      loops.rain.gain.gain.setTargetAtTime(storm ? .135 : mission.theme==='delta' ? .061 : 0,now,.26)
      loops.wash.gain.gain.setTargetAtTime(mission.naval ? .148 : 0,now,.28)
      if (!player) return
      // Tie passing landmarks to the flight clock, not the audio context clock.
      const segment=mission.sectors ? sectorAt(mission,game.time) : 0
      if (mission.sectors && segment>=0 && segment!==last.sector) {
        last.sector=segment
        const place=mission.sectors[segment]
        if (/铁路|换轨|火车/.test(place)) voice('whistle',0,.16,-.56,.21)
        if (/湾|港|码头|灯船|水道|船台|航道/.test(place)) voice('whistle',-13,.22,.58,.36)
        if (/机场|跑道/.test(place)) voice('pass',-3,.32,-.84,.15)
      }
      // Auxiliary cooldown jumps mark actual launches, independently of frame rate.
      const auxiliary=player.power>0 ? player.auxiliary : 0
      if (auxiliary>previousAuxiliary) {
        const pan=clamp(1.5*player.x/game.width,-.75,.75)
        if (player.weapon==='r') voice('rocket',0,.37,pan)
        else if (player.weapon==='c') voice('cannon',-2,.44,pan)
        else voice('cannon',9,.17,pan)
      }
      previousAuxiliary=auxiliary
      if (!game.enemies || now-(last.pass ?? -1)<.85) return
      const near=game.enemies.find(e=>e.D==null && e.kind!=='boss' && e.id!==lastPassId &&
        e.y>player.y-75 && e.y<player.y+15 && Math.abs(e.x-player.x)<164)
      if (near) {
        lastPassId=near.id
        play('pass',0,{x:near.x-player.x},game)
      }
    },
    play
  }
}
