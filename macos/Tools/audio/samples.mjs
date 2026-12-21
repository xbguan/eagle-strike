// Offline mono PCM, seeded for reproducible Unity builds.
const tau=Math.PI*2
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
export function makeClips(rate){
  let seed=187
  const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  function render(duration,sample){
    const data=new Float32Array(Math.round(rate*duration))
    const alpha = 1 - Math.exp(-6200 / rate)
    let low = 0, rumble = 0
    for (let i = 0; i < data.length; i++) {
      const noise = random() * 2 - 1
      low += (noise - low) * alpha
      rumble += (low - rumble) * alpha * .094
      data[i] = clamp(sample(i / rate, low, noise, rumble), -1, 1)
    }
    return data
  }

  // Bake asymmetric early reflections into the short instruments once.
  function hall(duration,sample) {
    const data=render(duration,sample)
    for(const lag of [.023,.041,.067,.103,.149]) {
      const offset=Math.round(lag*rate)
      for(let i=offset;i<data.length;i++) data[i]+=.176*data[i-offset]
    }
    for(let i=0;i<data.length;i++) data[i]*=Math.min(1,(data.length-i)/1300)
    return data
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
    const warm=new Float32Array(2048)
    for(let i=0;i<table.length;i++) {
      for(let n=0;n<partials.length;n++) {
        const harmonic=partials[n]*Math.sin(tau*i*(n+1)/table.length+n*.74)
        table[i]+=harmonic
        warm[i]+=harmonic/(1+n*n*.12)
      }
    }
    const players=brass ? 4 : 7
    const phase=Array.from({length:players},(_,i)=>i*.382)
    const vibrato=Float32Array.from({length:1024},(_,i)=>Math.sin(tau*i/1024)*.0036)
    return hall(duration,(t,mid)=>{
      let mix=0
      // Bow pressure and bell brightness peak on the attack. Individual
      // players settle into pitch before the sections open into vibrato.
      const edge=.36+.64*Math.exp(-(brass?6:9)*t)
      for(let i=0;i<players;i++) {
        const age=t-i*rise*.071
        if(age<=0) continue
        const bend=vibrato[Math.floor((4450+i*233)*age+i*326)&1023]*Math.min(1,age*6)
        const tuning=1+(i-(players-1)*.5)*(brass ? .0025 : .0029)-(brass?.018:.007)*Math.exp(-49*age)
        phase[i]+=fundamental*(tuning+bend)/rate
        const index=Math.floor(phase[i]*2048)&2047
        mix+=(warm[index]+(table[index]-warm[index])*edge)*Math.min(1,age/rise)
      }
      const noise=mid*(brass ? .028 : .085)*Math.min(1,t*80)*(.55+1.6*Math.exp(-34*t))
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
    pickup: notes([660, 990], .075),
    // Field drum played by two drummers, with a short flam and a delayed
    // wire buzz. Bake both heads into one voice for the audio thread.
    field: hall(.48,(t,mid,noise)=>{
      let sound=0
      for(const lag of [0,.017]){
        const a=t-lag
        if(a<0)continue
        const h=tau*(168*a+.24*(1-Math.exp(-114*a)))
        const skin=(.48*Math.sin(h)+.23*Math.sin(1.57*h)+.12*Math.sin(2.14*h))*Math.exp(-20*a)
        const wire=(.32*(noise-mid)+.49*mid)*Math.exp(-12*a)*Math.min(1,a*185)
        sound+=(lag?.85:.57)*(skin+wire+.23*noise*Math.exp(-130*a))*Math.min(1,a*900)
      }
      return sound
    }),
    // A low concert kettledrum, tuned to the score's tonic.
    timpani:hall(1.5,(t,mid,noise,bass)=>{
      const p=tau*(82.4069*t+.2*(1-Math.exp(-58*t)))
      return Math.min(1,420*t)*((.53*Math.sin(p)+.21*Math.sin(1.503*p)
        +.15*Math.sin(1.99*p)+.07*Math.sin(2.564*p))*Math.exp(-3.85*t)
        +(.35*mid+1.9*bass)*Math.exp(-43*t))
    })
  }
}
