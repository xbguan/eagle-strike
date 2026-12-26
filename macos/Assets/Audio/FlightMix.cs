using System;
using System.IO;
using System.Collections.Generic;
using System.Threading;

// Main thread publishes control values. Only the audio thread owns the voices.
internal sealed class FlightMix
{
    struct Note
    {
        public int Clip;
        public float At, Speed, Left, Right, Hold, Release;
    }

    sealed class Phrase
    {
        public float Duration;
        public Note[] Notes;
    }

    sealed class Mission
    {
        public float Wind, Rain, Wash;
        public float[] Starts;
        public Phrase[] Parts;
    }

    struct Voice
    {
        public float[] Clip;
        public float Cursor, Speed, Left, Right;
        public int Delay, Remaining, Tail;
    }

    readonly Mission[] missions;
    readonly Mission stations = new Mission {Starts=new float[3],Parts=new Phrase[3]};
    readonly float[][] clips;
    readonly Dictionary<string,int> sounds = new Dictionary<string,int>();
    readonly float[] cooldown;
    const int radioSlot = 48;
    readonly Voice[] voices = new Voice[radioSlot+1];
    readonly int rate;
    readonly float ratio;
    readonly int engine, throttle, wind, rain, wash, misfire;
    readonly int drum, snare, rollClip, basses, lowBrass, brass, horn, cello, spiccato;
    readonly int pursuit, tremolo, stab, bowUp, bowDown, callSign;
    readonly float[] ambience = new float[6];
    readonly float[] nearWall, farWall, ceiling, rear;
    int nearIndex, farIndex, ceilingIndex, rearIndex;

    // A single producer and consumer share a bounded ring. No blocking on the DSP thread.
    readonly Note[] effects = new Note[128];
    volatile int read, write;
    volatile int revision, selected, cue, endCue;
    volatile bool paused, muted, preview;
    volatile float roll;
    volatile float danger, approach = float.MaxValue;
    volatile bool warning, radio;
    int dispatch;
    volatile int station = -1;
    float tension, clearance, dialogue;
    float listener;
    int report;
    int pickup;
    volatile bool damaged;
    float misfireGain, previousAuxiliary, nextPass;
    int lastPass, lastSector;
    volatile float musicVolume = 1, effectsVolume = 1;
    int currentRevision, currentPart = -1, currentNote;
    Mission track;
    long clock;
    float bank, musicGain, level;
    float lastLeft, lastRight;
    float time, bossAt = -1;
    int phase, sector = -1, variant;

    public FlightMix(byte[] bytes, int outputRate)
    {
        rate = outputRate;
        nearWall = new float[(int)(rate*.0673f)];
        farWall = new float[(int)(rate*.0917f)];
        ceiling = new float[(int)(rate*.0377f)];
        rear = new float[(int)(rate*.0511f)];
        using (var reader = new BinaryReader(new MemoryStream(bytes)))
        {
            ratio = (float)reader.ReadInt32() / rate;
            clips = new float[reader.ReadInt32()][];
            cooldown = new float[clips.Length];
            for (int i = 0; i < clips.Length; i++)
            {
                sounds.Add(reader.ReadString(), i);
                var samples = new float[reader.ReadInt32()];
                for (int k = 0; k < samples.Length; k++)
                    samples[k] = reader.ReadInt16() / 32768f;
                clips[i] = samples;
            }
            missions = new Mission[reader.ReadInt32()];
            for (int i = 0; i < missions.Length; i++)
            {
                var m = missions[i] = new Mission();
                m.Wind = reader.ReadSingle();
                m.Rain = reader.ReadSingle();
                m.Wash = reader.ReadSingle();
                m.Starts = new float[reader.ReadInt32()];
                for (int j = 0; j < m.Starts.Length; j++) m.Starts[j] = reader.ReadSingle();
                // Sector themes, three boss phases, victory and defeat.
                m.Parts = new Phrase[m.Starts.Length + 5];
                for (int j = 0; j < m.Parts.Length; j++) m.Parts[j]=ReadPhrase(reader);
            }
            for(int j=0;j<stations.Parts.Length;j++) stations.Parts[j]=ReadPhrase(reader);
            if (reader.BaseStream.Position != bytes.Length) throw new InvalidDataException("FlightBank size");
        }
        engine = sounds["engine"];
        throttle = sounds["throttle"];
        wind = sounds["wind"];
        rain = sounds["rain"];
        wash = sounds["wash"];
        misfire = sounds["misfire"];
        drum = sounds["drum"];
        snare = sounds["snare"];
        rollClip = sounds["roll"];
        basses = sounds["basses"];
        pursuit = sounds["pursuit"];
        tremolo = sounds["tremolo"];
        stab = sounds["stab"];
        bowUp = sounds["bowUp"];
        bowDown = sounds["bowDown"];
        lowBrass = sounds["lowBrass"];
        brass = sounds["brass"];
        horn = sounds["horn"];
        cello = sounds["cello"];
        spiccato = sounds["spiccato"];
        callSign = sounds["signal"];
    }

    static Phrase ReadPhrase(BinaryReader reader)
    {
        var p = new Phrase {Duration=reader.ReadSingle(),Notes=new Note[reader.ReadInt32()]};
        for(int k=0;k<p.Notes.Length;k++)
        {
            p.Notes[k] = new Note {
                Clip = reader.ReadInt32(), At = reader.ReadSingle(), Speed = reader.ReadSingle(),
                Left = reader.ReadSingle(), Right = reader.ReadSingle(),
                Hold = reader.ReadSingle(), Release = reader.ReadSingle()
            };
        }
        return p;
    }

    public void Opening() => Begin(0,false);

    public void Menu(int location)
    {
        location = Math.Max(0, Math.Min(location, stations.Parts.Length-1));
        if(station==location) {preview=true;paused=false;return;}
        Begin(location,true);
    }

    public void Select(int id,bool musicOnly=false)
    {
        selected = Math.Max(0, Math.Min(id - 1, missions.Length - 1));
        Begin(-1,musicOnly);
    }

    void Begin(int location,bool musicOnly)
    {
        station = location;
        preview = musicOnly;
        radio = false;
        Volatile.Write(ref dispatch,0);
        listener = 0;
        report = variant = 0;
        time = 0;
        phase = cue = endCue = 0;
        bossAt = sector = -1;
        roll = previousAuxiliary = nextPass = 0;
        damaged = false;
        Battle(0,false,float.MaxValue);
        lastPass = lastSector = -1;
        paused = false;
        Array.Clear(cooldown, 0, cooldown.Length);
        revision++;
    }

    public void Pause(bool value) => paused = value;
    public void Radio(bool active) => radio = active;
    // The most recent call sign has its own voice, separate from the
    // effects queue and its warning cooldowns. Publish in one atomic write.
    public void Dispatch(int sender,float level)
    {
        if(paused || preview || !(level>0) || (uint)sender>2) return;
        int volume=(int)(Math.Min(1f,level)*65535+.5f);
        Volatile.Write(ref dispatch,(volume<<2)|sender);
    }
    public void Music(bool value) => muted = !value;
    public void Levels(float music, float effects)
    {
        musicVolume = Math.Max(0, Math.Min(1, music));
        effectsVolume = Math.Max(0, Math.Min(1, effects));
    }
    public void Phase(int value) => phase = value;
    public void Sector(int value) => sector = value;

    public void Battle(int incoming,bool marked,float secondsToBoss)
    {
        danger = Math.Min(1, incoming / 24f);
        warning = marked;
        approach = secondsToBoss;
    }

    public void Draw(float seconds, bool boss, float bankValue)
    {
        if (seconds < time) Array.Clear(cooldown, 0, cooldown.Length);
        time = seconds;
        roll = Math.Min(1, Math.Abs(bankValue)*1.95f);
        var starts = missions[selected].Starts;
        if (preview)
        {
            // The bank holds eight bars per phrase. Audition two bars of each
            // sector and the opening boss phrase before returning to sector one.
            var parts = missions[selected].Parts;
            float duration = 0;
            for (int j=0; j<=starts.Length; j++) duration += parts[j].Duration*.25f;
            float at = seconds % duration;
            int index = 0;
            while (index < starts.Length && at >= parts[index].Duration*.25f)
                at -= parts[index++].Duration*.25f;
            cue = index;
            return;
        }
        if (!boss)
        {
            bossAt = -1;
            int i = 0;
            while (i + 1 < starts.Length && seconds >= starts[i + 1]) i++;
            cue = sector < 0 ? i : Math.Min(sector, starts.Length - 1);
        }
        else
        {
            if (bossAt < 0) bossAt = seconds;
            int inferred = selected == 21 && seconds - bossAt > 16 ? 3 : seconds - bossAt > 9 ? 2 : 1;
            cue = starts.Length + Math.Min(3, phase > 0 ? phase : inferred) - 1;
        }
    }

    public void Flight(int hp, float x, float auxiliary, string weapon, string route, int segment)
    {
        listener=x;
        damaged = hp > 0 && hp <= 2;
        if (auxiliary > previousAuxiliary)
            Play(weapon == "r" ? "rocket" : weapon == "c" ? "cannon" : "spread",0,x);
        previousAuxiliary = auxiliary;
        if (segment < 0 || segment == lastSector || string.IsNullOrEmpty(route)) return;
        lastSector = segment;
        int start = 0;
        for (int i=0; i<segment; i++)
        {
            start = route.IndexOf('›',start)+1;
            if (start == 0) return;
        }
        int end = route.IndexOf('›',start);
        int count = (end < 0 ? route.Length : end)-start;
        bool Has(string key) => route.IndexOf(key,start,count,StringComparison.Ordinal) >= 0;
        if (Has("铁路") || Has("换轨") || Has("火车")) Play("whistle",0,-455);
        if (Has("湾") || Has("港") || Has("码头") || Has("灯船") ||
            Has("水道") || Has("船台") || Has("航道")) Play("harbor",0,471);
        if (Has("机场") || Has("跑道")) Play("runway",0,-682);
    }

    public bool Passing(int id, float dx, float dy)
    {
        if (id == lastPass || time < nextPass || dy <= -75 || dy >= 15 || Math.Abs(dx) >= 164) return false;
        lastPass = id;
        nextPass = time+.85f;
        Play("pass",0,dx+listener);
        return true;
    }

    public void Play(string type, float size, float x)
    {
        if (type == null || paused || endCue != 0) return;
        float gain = .48f, gap = .09f, speed = 1;
        switch (type)
        {
            case "win": endCue = 1; return;
            case "lose": endCue = 2; return;
            case "boss": type = "signal"; gain = .33f; speed = .794f; break;
            case "fire": gain = .22f; gap = .055f; break;
            case "jet": type = "flame"; gain = .49f; speed = .5612f; break;
            case "hit": gain = .15f; gap = .055f; break;
            case "salvo":
                type = ++variant % 3 == 0 ? "flak" : variant % 2 == 0 ? "shell" : "tracer";
                gain = .15f; gap = .21f; break;
            case "lock": type = "siege"; gain = .27f; break;
            case "sight": case "sweep": case "signal": gain = .29f; break;
            case "tracer": case "burst": gain = .19f; gap = .08f; break;
            case "shell": case "flak": gain = .32f; gap = .16f; break;
            case "laser": gain = .32f; gap = .4f; break;
            case "rocket": gain = .37f; break;
            case "cannon": gain = .44f; speed = .891f; break;
            case "spread": type = "cannon"; gain = .17f; speed = 1.682f; break;
            case "whistle": gain = .16f; break;
            case "harbor": type = "whistle"; gain = .22f; speed = .472f; break;
            case "runway": type = "pass"; gain = .32f; speed = .841f; break;
            case "pass": gain = .34f; gap = .85f; break;
            case "crash": type = missions[selected].Wash > 0 ? "splash" : "explode"; break;
            case "explode": gain = .6f; speed = Math.Max(.75f, 1.12f - .003f * size); gap = .073f; break;
            case "chain": gap = .12f; gain = .58f; break;
            case "blast": gain = .86f; break;
            case "hurt": gain = .77f; break;
            case "strafe": return; // Fire already covers this weapon.
        }
        if (!sounds.TryGetValue(type, out int clip) || time < cooldown[clip]) return;
        cooldown[clip] = time + gap;
        bool impact = type=="explode" || type=="chain" || type=="blast" || type=="splash";
        if(impact || type=="hit" || type=="fire" || type=="cannon" || type=="shell" || type=="burst")
            speed *= 1 + ((++report*5)%13-6)*(impact?.013f:.006f);
        float delta = x-listener;
        float pan = type=="pass" ? delta/182 : (x*.43f+delta*.57f)/705;
        pan = Math.Min(.86f, Math.Max(-.86f,pan));
        if(impact || type=="shell" || type=="burst" || type=="flak")
            gain *= 1f/(1+.00000052f*delta*delta);
        int next = (write + 1) % effects.Length;
        if (next == read) return;
        effects[write] = new Note {
            Clip = clip, Speed = speed,
            Left = gain * (float)Math.Sqrt((1-pan)*.5),
            Right = gain * (float)Math.Sqrt((1+pan)*.5)
        };
        write = next;
    }

    void Start(Note n, int delay, bool score, bool call=false)
    {
        int first = call ? radioSlot : score ? 0 : 28;
        int limit = score ? 28 : radioSlot;
        int slot = first;
        for (int i = first; i < limit; i++)
        {
            if (voices[i].Remaining < voices[slot].Remaining) slot = i;
            if (voices[i].Remaining == 0) { slot = i; break; }
        }
        float speed = n.Speed * ratio;
        float[] clip = clips[n.Clip];
        int remaining = (int)((clip.Length - 1) / speed);
        if (n.Hold > 0) remaining = Math.Min(remaining, (int)((n.Hold+n.Release)*rate));
        voices[slot] = new Voice {
            Clip = clip, Delay = delay, Speed = speed,
            Left = n.Left, Right = n.Right, Remaining = remaining,
            Tail = (int)(n.Release*rate)
        };
    }

    // The pursuit desk plays the written offbeats only under fire.
    void Orchestrate(Note n,int delay)
    {
        float weight = 1;
        if (n.Clip == pursuit)
        {
            if (tension < .18f) return;
            weight = (tension-.18f)*1.64f;
        }
        else if (n.Clip == tremolo) weight = .48f+.94f*tension;
        else if (n.Clip == stab) weight = .62f+.71f*tension;
        else if (n.Clip == bowUp || n.Clip == bowDown) weight = .87f+.55f*tension;
        else if (n.Clip == snare || n.Clip == rollClip) weight = .80f+.48f*tension;
        else if (n.Clip == drum || n.Clip == basses) weight = .91f+.26f*tension;
        else if (n.Clip == spiccato || n.Clip == cello) weight = .82f+.43f*tension;
        else if (n.Clip == horn || n.Clip == brass || n.Clip == lowBrass) weight = .96f+.28f*tension;
        n.Left *= weight;
        n.Right *= weight;
        Start(n,delay,true);
    }

    void Schedule(int count, int part, bool ending)
    {
        if (part != currentPart)
        {
            for (int i = 0; i < 28; i++)
            {
                ref var v = ref voices[i];
                int tail = Math.Min(v.Remaining, rate / 14);
                if (v.Remaining < v.Tail)
                {
                    float envelope = (float)v.Remaining / v.Tail;
                    v.Left *= envelope;
                    v.Right *= envelope;
                }
                v.Remaining = v.Tail = tail;
            }
            currentPart = part;
            currentNote = 0;
            clock = 0;
        }
        bool boss = !ending && part >= track.Starts.Length;
        float lead = approach;
        float intensity = ending ? 0 : boss ? Math.Max(danger,.7f+.15f*(part-track.Starts.Length))
            : Math.Max(danger,Math.Max(damaged ? .58f : 0,1-lead/4));
        float seconds = (float)count/rate;
        tension += (intensity-tension)*Math.Min(1,seconds/(intensity>tension ? .19f : 1.25f));
        // A two-stroke snare pickup leads into a short rest for the boss
        // signal. Both strokes use the music bus, never the effects ring.
        if (ending || boss || lead > 1) pickup = 0;
        else if (lead < (pickup==0 ? .62f : .36f) && pickup < 2)
        {
            bool accent = lead < .36f;
            pickup = accent ? 2 : 1;
            if (!muted && lead > .12f)
                Start(new Note{Clip=rollClip,Speed=accent ? 1.18f : .98f,Left=accent ? .29f : .21f,
                    Right=accent ? .31f : .18f,Hold=.16f,Release=.05f},0,true);
        }
        var p = track.Parts[part];
        int span = (int)(p.Duration*rate);
        while (true)
        {
            if (currentNote == p.Notes.Length)
            {
                if (ending || clock + count <= span) break;
                currentNote = 0;
                clock -= span;
            }
            Note n = p.Notes[currentNote];
            int delay = (int)(n.At*rate-clock);
            if (delay >= count) break;
            if (!muted)
            {
                if (ending) Start(n,Math.Max(0,delay),true);
                else if (boss || lead>.15f) Orchestrate(n,Math.Max(0,delay));
            }
            currentNote++;
        }
        clock += count;
    }

    void Loop(float[] data, int channels, int index, int clip, float gain, float speed)
    {
        if (gain <= 0) return;
        float[] src = clips[clip];
        float cursor = ambience[index];
        for (int i = 0; i < data.Length; i+=channels)
        {
            int j = (int)cursor;
            float value = src[j] * gain;
            data[i] += value;
            if (channels > 1) data[i+1] += value;
            cursor += speed*ratio;
            if (cursor >= src.Length) cursor -= src.Length;
        }
        ambience[index] = cursor;
    }

    // Cross-fed early reflections on the orchestral bus only. Keep the
    // centre dry for the engine, warning beeps and directional gunfire.
    void Hall(float[] data,int channels,float send)
    {
        if (channels < 2) return;
        for (int k=0;k<data.Length;k+=channels)
        {
            // Diffuse the direct signal in a pair of all-pass delays before
            // the long reflections. The dry signal retains its transients.
            float a=nearWall[nearIndex], b=farWall[farIndex];
            float earlyLeft=ceiling[ceilingIndex]-.54f*data[k];
            float earlyRight=rear[rearIndex]-.54f*data[k+1];
            ceiling[ceilingIndex]=data[k]+.54f*earlyLeft;
            rear[rearIndex]=data[k+1]+.54f*earlyRight;
            nearWall[nearIndex]=earlyLeft+.445f*(a+b);
            farWall[farIndex]=earlyRight+.445f*(b-a);
            data[k]+=(b+.42f*earlyRight)*send;
            data[k+1]+=(a+.42f*earlyLeft)*send;
            if (++nearIndex==nearWall.Length) nearIndex=0;
            if (++farIndex==farWall.Length) farIndex=0;
            if (++ceilingIndex==ceiling.Length) ceilingIndex=0;
            if (++rearIndex==rear.Length) rearIndex=0;
        }
    }

    // No allocations or Unity API calls in the audio callback.
    public void Render(float[] data, int channels)
    {
        Array.Clear(data, 0, data.Length);
        if (paused || revision == 0 || data.Length==0)
        {
            lastLeft = lastRight = 0;
            return;
        }
        int rev = revision;
        bool bridge = false;
        if (currentRevision != rev)
        {
            Array.Clear(voices, 0, voices.Length);
            Array.Clear(nearWall,0,nearWall.Length);
            Array.Clear(farWall,0,farWall.Length);
            Array.Clear(ceiling,0,ceiling.Length);
            Array.Clear(rear,0,rear.Length);
            nearIndex=farIndex=ceilingIndex=rearIndex=0;
            var nextTrack = station>=0 ? stations : missions[selected];
            bridge = track!=null && (track==stations || nextTrack==stations);
            track = nextTrack;
            currentPart = -1;
            currentRevision = rev;
            level = misfireGain = tension = clearance = musicGain = dialogue = 0;
            pickup = 0;
        }
        int ending = track==stations ? 0 : endCue;
        int part = track==stations ? Math.Max(0,station) :
            ending == 0 ? Math.Min(cue, track.Parts.Length-3) : track.Parts.Length-3+ending;
        Schedule(data.Length / channels, part, ending != 0);
        int stop = write;
        while (read != stop)
        {
            Start(effects[read],0,false);
            read = (read+1)%effects.Length;
        }
        if(Volatile.Read(ref dispatch)!=0)
        {
            int call=Interlocked.Exchange(ref dispatch,0);
            int sender=call&3;
            float gain=(call>>2)*(.23f/65535);
            float pan=sender==1 ? -.14f : sender==2 ? .14f : 0;
            if(gain>0 && !preview)
                Start(new Note{Clip=callSign,Speed=sender==0?.67f:sender==1?1.24f:1.49f,
                    Left=gain*(1-pan),Right=gain*(1+pan),Hold=.16f,Release=.085f},0,false,true);
        }
        bank += (roll-bank) * .23f;
        float fx = preview ? 0 : effectsVolume;
        bool signal = ending==0 && warning;
        float seconds = (float)data.Length/(channels*rate);
        clearance += ((signal ? .34f : 0)-clearance)*Math.Min(1,seconds/(signal ? .04f : .32f));
        dialogue += ((radio ? .42f : 0)-dialogue)*Math.Min(1,seconds/(radio ? .038f : .38f));
        bool rest = ending==0 && part<track.Starts.Length && approach<=.15f;
        float prior = musicGain;
        musicGain += ((muted || rest ? 0 : .93f-Math.Max(dialogue,clearance))-musicGain)*Math.Min(1,seconds/.043f);
        float step = data.Length>0 ? (musicGain-prior)*musicVolume*channels/data.Length : 0;
        float score = prior * musicVolume;
        for (int i = 0; i < voices.Length; i++)
        {
            if (i==28)
            {
                float tail=ending==0 ? 1 : Math.Max(0,Math.Min(1,(track.Parts[part].Duration-(float)clock/rate)*6));
                Hall(data,channels,muted || musicVolume==0 ? 0 : (track==stations?.38f:.28f)*musicGain*tail);
            }
            ref var v = ref voices[i];
            if (v.Remaining <= 0) continue;
            int begin = v.Delay * channels;
            v.Delay = 0;
            float delta = i < 28 ? step : 0;
            float gain = i < 28 ? score+delta*(begin/channels) : i==radioSlot ? 1 : fx;
            for (int k = begin; k < data.Length && v.Remaining > 0; k+=channels)
            {
                int j = (int)v.Cursor;
                if (j >= v.Clip.Length-1) { v.Remaining = 0; break; }
                float sample = v.Clip[j] + (v.Clip[j+1]-v.Clip[j])*(v.Cursor-j);
                if (v.Remaining < v.Tail) sample *= (float)v.Remaining / v.Tail;
                sample *= gain;
                gain += delta;
                data[k] += channels > 1 ? sample * v.Left : sample * (v.Left+v.Right)*.5f;
                if (channels > 1) data[k+1] += sample * v.Right;
                v.Cursor += v.Speed;
                v.Remaining--;
            }
        }
        if (ending == 0 && !preview)
        {
            fx *= 1-dialogue;
            Loop(data,channels,0,engine,.114f*fx,1+bank*.17f);
            Loop(data,channels,1,throttle,(.055f+bank*.058f)*fx,1+bank*.17f);
            Loop(data,channels,2,wind,(track.Wind+bank*.075f)*fx,1);
            Loop(data,channels,3,rain,track.Rain*fx,1);
            Loop(data,channels,4,wash,track.Wash*fx,1);
            misfireGain += ((damaged ? .22f : 0)-misfireGain)*Math.Min(1, data.Length/(channels*rate*.12f));
            if (misfireGain > .0001f) Loop(data,channels,5,misfire,misfireGain*fx,1);
        }
        level = Math.Min(.69f, level+.16f);
        for (int i=0; i<data.Length; i++)
        {
            float x = data[i]*level;
            data[i] = x / (1f + .54f*x*x);
        }
        // Join the outgoing waveform to a fresh cue over up to 4 ms.
        // An explicit mute or pause must never bring old samples back.
        if(bridge && !muted && musicVolume>0)
        {
            int frames=Math.Min(rate/250,data.Length/channels);
            for(int i=0;i<frames;i++)
            {
                float u=(float)i/frames;
                float fade=u*u*(3-2*u);
                int j=i*channels;
                data[j]=lastLeft+(data[j]-lastLeft)*fade;
                if(channels>1)data[j+1]=lastRight+(data[j+1]-lastRight)*fade;
            }
        }
        lastLeft=data[data.Length-channels];
        lastRight=channels>1 ? data[data.Length-channels+1] : lastLeft;
    }
}
