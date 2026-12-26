using System;
using System.Diagnostics;
using System.IO;
using System.Collections.Generic;

static class Verify
{
    static float Peak;
    static long frames;
    static void Check(bool result, string message)
    {
        if (!result) throw new Exception(message);
    }

    static double Energy(float[] data)
    {
        double sum = 0;
        foreach (float v in data)
        {
            Check(!float.IsNaN(v) && Math.Abs(v) <= 1, "Invalid output");
            Peak = Math.Max(Peak, Math.Abs(v));
            sum += v*v;
        }
        return Math.Sqrt(sum / data.Length);
    }

    // Optional listening copies, rendered by the shipping mixer without a
    // running game, a microphone or any changes to the system volume.
    static void Audition(byte[] bytes,string name,int seconds,int id,Action<FlightMix,float> advance)
    {
        const int rate=32000;
        var mix=new FlightMix(bytes,rate);
        mix.Select(id);
        var buffer=new float[1280];
        var path="Verification/Mac/Music/";
        Directory.CreateDirectory(path);
        using(var file=new BinaryWriter(File.Create(path+name+".wav")))
        {
            int length=seconds*rate*4;
            file.Write(0x46464952); file.Write(length+36); file.Write(0x45564157);
            file.Write(0x20746d66); file.Write(16); file.Write((short)1); file.Write((short)2);
            file.Write(rate); file.Write(rate*4); file.Write((short)4); file.Write((short)16);
            file.Write(0x61746164); file.Write(length);
            for(int frame=0;frame<seconds*50;frame++)
            {
                advance(mix,frame/50f);
                mix.Render(buffer,2);
                foreach(float sample in buffer)file.Write((short)(sample*32767));
            }
        }
    }

    static void ListeningCopies(byte[] bytes)
    {
        Audition(bytes,"base",40,1,(m,t)=>m.Menu(0));
        Audition(bytes,"map",20,1,(m,t)=>m.Menu(1));
        Audition(bytes,"hangar",20,1,(m,t)=>m.Menu(2));
        foreach(int id in new[]{3,22})
        {
            float duration=id==3?61:90;
            Audition(bytes,id+"-flight",(int)duration+26,id,(m,t)=>{
                m.Levels(1,0);
                m.Phase(t<duration+9 ? 1 : id==22 && t>duration+16 ? 3 : 2);
                m.Draw(t,t>=duration,0);
                m.Battle((int)(t*3)%25,false,t>=duration?999:duration-t);
                if(t>=duration+24)m.Play("win",0,0);
            });
        }
        Audition(bytes,"defeat",7,3,(m,t)=>{
            m.Draw(t,true,0);
            if(t>=5.8f)m.Play("lose",0,0);
        });
        Audition(bytes,"weapons",8,3,(m,t)=>{
            m.Music(false);
            m.Draw(t,false,.3f);
            if(t<1)m.Play("fire",0,0);
            if(t>=1 && t<1.1f)m.Play("pass",0,-125);
            if(t>=2 && t<2.5f)m.Play("shell",0,450);
            if(t>=3 && t<3.05f)m.Play("bomb",0,0);
            if(t>=3.6f && t<3.65f)m.Play("blast",65,30);
            if(t>=4.4f && t<4.45f)m.Play("chain",32,-420);
            if(t>=6 && t<6.05f)m.Play("splash",65,550);
        });
        Audition(bytes,"dispatch",6,3,(m,t)=>{
            m.Music(false);
            m.Levels(0,t<3?0:1);
            m.Draw(t,false,0);
            int frame=(int)Math.Round(t*50);
            if(frame%50!=10)return;
            int role=frame/50%3;
            m.Dispatch(role,.8f);
            if(t>3)m.Play(role==0?"boss":role==1?"sight":"signal",0,0);
        });
    }

    static void Main()
    {
        var bytes = File.ReadAllBytes("Assets/Audio/Resources/FlightBank.bytes");
        if(Environment.GetEnvironmentVariable("REEF_AUDIO_PREVIEWS")=="1")ListeningCopies(bytes);
        var mix = new FlightMix(bytes, 48000);
        var block = new float[2048];
        var sig = new HashSet<long>();
        var watch = Stopwatch.StartNew();
        double min = 1, max = 0;
        int count = 0;
        for (int id = 1; id <= 22; id++)
        {
            int scenes = id == 1 ? 5 : id == 22 ? 4 : 3;
            for (int part = 0; part < scenes + 5; part++)
            {
                mix.Select(id);
                mix.Sector(part);
                mix.Phase(part-scenes+1);
                mix.Draw(0, part>=scenes, .1f);
                if (part>=scenes+3) mix.Play(part==scenes+3 ? "win" : "lose",0,0);
                double rms = 0;
                long hash = 0;
                for (int b = 0; b < 48; b++)
                {
                    mix.Render(block,2);
                    frames += 1024;
                    rms += Energy(block);
                    hash = unchecked(hash*1000003+(long)(block[10]*10000000));
                }
                Check(sig.Add(hash),$"Duplicate opening in mission {id}, part {part}");
                rms /= 48;
                Check(rms > .001, "Unexpected silence");
                min = Math.Min(min,rms);
                max = Math.Max(max,rms);
                count++;
            }
        }
        var left = new FlightMix(bytes, 44100);
        var right = new FlightMix(bytes, 44100);
        left.Select(1);
        right.Select(1);
        left.Music(false);
        right.Music(false);
        var reference = new float[block.Length];
        var station=new FlightMix(bytes,44100);
        var radio=new FlightMix(bytes,44100);
        station.Opening();
        station.Levels(1,0);
        radio.Menu(0);
        for(int i=0;i<175;i++)
        {
            if(i<136) station.Draw(i*1024f/44100,false,.5f);
            else station.Menu(0);
            station.Render(block,2);radio.Render(reference,2);
            Check(Energy(block)==Energy(reference),"Opening theme restarted");
        }
        for(int location=0;location<3;location++)
        {
            station=new FlightMix(bytes,44100);
            radio=new FlightMix(bytes,44100);
            station.Menu(location); radio.Menu(location);
            station.Music(true);
            long key=0;
            double normalVolume=0,radioVolume=0;
            for(int i=0;i<90;i++)
            {
                station.Menu(location);
                radio.Radio(i>=30);
                station.Render(block,2); radio.Render(reference,2);
                if(i<30)Check(Energy(block)==Energy(reference),"Repeated menu restart");
                if(i>45){normalVolume+=Energy(block);radioVolume+=Energy(reference);}
                key=unchecked(key*1000003+(long)(block[254]*10000000));
            }
            Check(normalVolume>.2 && radioVolume>0 && radioVolume<.72*normalVolume,"Radio mix "+location);
            Check(sig.Add(key),"Repeated menu music");
            station.Music(false);
            for(int i=0;i<32;i++) station.Render(block,2);
            Check(Energy(block)<.0001,"Menu mute");
        }
        station.Select(3); station.Levels(0,1);
        station.Render(block,2);
        Check(Energy(block)>.0001,"No engine after menu");
        station.Levels(1,1); station.Music(true);
        foreach(int destination in new[]{0,1,2,-1,1,-2})
        {
            for(int i=0;i<43;i++)station.Render(block,2);
            float lastLeft=block[block.Length-2],lastRight=block[block.Length-1];
            if(destination<0)station.Select(3,destination==-1);
            else station.Menu(destination);
            station.Render(block,2);
            Check(Math.Abs(lastLeft-block[0])+Math.Abs(lastRight-block[1])<.0001f,
                "Abrupt menu change "+destination);
        }
        Console.WriteLine("3 menu scores, location continuity, music mute and radio ducking verified");
        var calls=new HashSet<long>();
        for(int sender=0;sender<3;sender++)
        {
            double prior=0;
            for(int volume=0;volume<=5;volume++)
            {
                station.Select(3);
                station.Music(false);
                station.Levels(0,0);
                station.Dispatch(sender,volume*.2f);
                double sum=0;
                long key=0;
                for(int i=0;i<16;i++)
                {
                    station.Render(block,2);
                    sum+=Energy(block);
                    key=unchecked(key*1000003+(long)(block[120]*10000000));
                }
                Check(Energy(block)==0,"Radio tone tail");
                Check(volume==0 ? sum==0 : sum>prior+.005,"Independent radio volume "+sender);
                prior=sum;
                if(volume==5)Check(calls.Add(key),"Indistinct radio tone");
            }
            foreach(string cue in new[]{"boss","signal","sight","lock"})
            {
                station.Select(3); radio.Select(3);
                station.Music(false); radio.Music(false);
                station.Levels(0,1); radio.Levels(0,1);
                station.Dispatch(sender,1); radio.Dispatch(sender,0);
                station.Play(cue,0,0); radio.Play(cue,0,0);
                double withTone=0,withoutTone=0;
                for(int i=0;i<12;i++)
                {
                    station.Render(block,2); radio.Render(reference,2);
                    withTone+=Energy(block); withoutTone+=Energy(reference);
                }
                Check(withTone>withoutTone && withTone>prior,"Missing radio or warning "+cue);
            }
        }
        Console.WriteLine("3 radio call signs, 6 independent levels and 12 concurrent warnings verified");
        // Identical flybys mirrored about the listener must swap both channels.
        foreach(int side in new[]{-1,1})
        {
            var pass=new FlightMix(bytes,44100);
            pass.Select(1); pass.Music(false); pass.Flight(5,250,0,"","",0);
            pass.Passing(4,side*120,0);
            double a=0,b=0;
            for(int i=0;i<37;i++)
            {
                pass.Render(block,2);
                for(int k=0;k<block.Length;k+=2)
                {
                    a+=block[k]*block[k];
                    b+=block[k+1]*block[k+1];
                }
            }
            Check(side*(b-a)>.15*(a+b),"Flyby placement");
        }
        left.Render(block,2);
        right.Render(reference,2);
        Check(Energy(block)>0 && Energy(block)==Energy(reference), "Engine missing or nondeterministic");
        left.Play("blast",220,450);
        left.Render(block,2);
        right.Render(reference,2);
        Check(Energy(block)>Energy(reference)*2, "Music toggle suppressed blast");
        left.Pause(true);
        left.Render(block,2);
        Check(Energy(block)==0,"Paused bus must be silent");
        left.Pause(false);
        left.Render(block,2);
        Check(Energy(block)>0,"Cannot resume");
        right.Music(true);
        for (int i=0; i<50; i++) right.Render(reference,2);
        Check(Energy(reference)>.012,"Music did not resume");
        string[] cues = {"jet","bomb","blast","chain","explode","fire","hit","crash","laser","sight","salvo","signal","hurt","power","pickup","boss","wing","tail","flame","lock","missile","sweep","burst","splash","pass","whistle","rocket","cannon","spread","runway","harbor"};
        foreach (string cue in cues)
        {
            left.Select(14);
            right.Select(14);
            right.Music(false);
            for(int b=0;b<30;b++) { left.Render(block,2); right.Render(reference,2); }
            left.Play(cue,42,35);
            left.Render(block,2);
            right.Render(reference,2);
            Check(Math.Abs(Energy(block)-Energy(reference))>1e-6, "Inactive "+cue);
        }

        foreach (var trigger in new[]{"fault","flyby","rail","port","airfield","r","c","w"})
        {
            var test = new FlightMix(bytes,48000);
            var control = new FlightMix(bytes,48000);
            test.Select(1); control.Select(1);
            test.Music(false); control.Music(false);
            string route = trigger=="rail" ? "河谷 › 铁路" : trigger=="port" ? "林地 › 港口" :
                trigger=="airfield" ? "丘陵 › 跑道" : "平原 › 雪线";
            test.Flight(trigger=="fault"?2:3,90,trigger.Length==1?.2f:0,trigger,route,1);
            if(trigger=="flyby")
            {
                Check(!test.Passing(1,174,0) && !test.Passing(1,0,-80),"Distant pass");
                Check(test.Passing(1,80,0) && !test.Passing(2,50,0),"Pass cooldown");
                test.Draw(1,false,0);
                Check(!test.Passing(1,1,0) && test.Passing(2,50,0),"Repeated pass");
            }
            double delta=0;
            for(int i=0;i<32;i++)
            {
                test.Render(block,2); control.Render(reference,2);
                delta+=Math.Abs(Energy(block)-Energy(reference));
            }
            Check(delta>.0001,"Flight trigger missing: "+trigger);
        }

        // Route 01 reaches the boss after 18.46 s and loops at 21.62 s.
        foreach (float at in new[]{19f,22f})
        {
            var preview = new FlightMix(bytes,48000);
            var battle = new FlightMix(bytes,48000);
            preview.Select(1,true); battle.Select(1);
            battle.Levels(1,0);
            preview.Draw(at,false,0);
            battle.Draw(0,at==19,0);
            for(int i=0;i<16;i++)
            {
                preview.Render(block,2); battle.Render(reference,2);
                Check(Energy(block)==Energy(reference),"Preview cue mismatch at "+at);
            }
        }

        // Compare identical scores with and without incoming fire. No
        // recorded effects are needed, so both sides have the same clock.
        for(int id=1;id<=22;id++)
        {
            left.Select(id); right.Select(id);
            left.Levels(1,0); right.Levels(1,0);
            left.Music(true); right.Music(true);
            left.Battle(24,false,float.MaxValue);
            double contrast=0;
            for(int i=0;i<60;i++)
            {
                left.Render(block,2);
                right.Render(reference,2);
                contrast+=Math.Abs(Energy(block)-Energy(reference));
            }
            Check(contrast>.01,"Inactive orchestration "+id);
            for(int i=0;i<32;i++)
            {
                left.Battle(24,false,(31-i)*1024f/44100);
                left.Render(block,2);
            }
            Check(Energy(block)<.002,"Missing pre-boss rest "+id);
            left.Draw(90,true,0);
            for(int i=0;i<12;i++)left.Render(block,2);
            Check(Energy(block)>.005,"Silent boss "+id);
        }
        // Start with matching ambience cursors after the unequal lead-in runs.
        left = new FlightMix(bytes,44100);
        right = new FlightMix(bytes,44100);
        left.Select(9); right.Select(9);
        left.Levels(1,1); right.Levels(1,1);
        left.Music(false); right.Music(false);
        for(int i=0;i<50;i++)
        {
            left.Battle(24,true,(49-i)*1024f/44100);
            if(i==36){left.Play("sight",0,0);right.Play("sight",0,0);}
            left.Render(block,2); right.Render(reference,2);
            Check(Energy(block)==Energy(reference),"Muted pickup leaked into effects");
        }
        Console.WriteLine("22 adaptive scores, 22 boss pickups and isolated music mute verified");

        for(int id=1;id<=22;id++)
        {
            left.Select(id); right.Select(id);
            left.Music(true); right.Music(true);
            left.Levels(1,0); right.Levels(1,0);
            left.Battle(18,true,10); right.Battle(18,false,10);
            double ducked=0,normal=0;
            for(int i=0;i<24;i++)
            {
                left.Render(block,2); right.Render(reference,2);
                if(i<8)continue;
                ducked+=Energy(block); normal+=Energy(reference);
            }
            Check(ducked<normal*.8 && ducked>normal*.4,"Warning mix "+id);
            left.Levels(0,1); right.Levels(0,1);
            left.Play("sight",0,0); right.Play("sight",0,0);
            left.Render(block,2); right.Render(reference,2);
            Check(Energy(block)>0 && Energy(block)==Energy(reference),"Room leak "+id);
            foreach(bool won in new[]{false,true})
            {
                mix.Select(id); mix.Levels(1,0);
                mix.Draw(100,true,0);
                for(int i=0;i<18;i++)mix.Render(block,2);
                mix.Play(won?"win":"lose",0,0);
                int blocks=(int)((won?1.7:1.05)*48000/1024);
                for(int i=0;i<blocks;i++)mix.Render(block,2);
                Check(Energy(block)<.002,"Truncated ending "+id+" "+won);
            }
        }
        Console.WriteLine("22 warning mixes, room isolation and 44 ending tails verified");

        var perf = Stopwatch.StartNew();
        mix.Select(22);
        mix.Levels(1,1);
        long initial = GC.GetAllocatedBytesForCurrentThread();
        for(int i=0;i<6000;i++)
        {
            float time = i*1024f/48000;
            mix.Draw(time,time>90,.3f);
            mix.Battle(i%25,i%220<18,time<90 ? 90-time : float.MaxValue);
            mix.Flight(i%400<80?2:4,0,0,"","河谷 › 铁路",i%600/300);
            mix.Play("fire",8,60);
            mix.Play("salvo",0,300);
            if(i%54==0) mix.Dispatch((i/54)%3,.8f);
            if(i%5==0) mix.Play("explode",55,-340);
            mix.Render(block,2);
        }
        long alloc = GC.GetAllocatedBytesForCurrentThread()-initial;
        perf.Stop();
        Check(alloc==0,"Allocation in mixer");
        Console.WriteLine($"parts={count+3}, fingerprints={sig.Count}, seconds={frames/48000f:F1}, rms={min:F4}..{max:F4}, peak={Peak:F4}, effects={cues.Length}");
        Console.WriteLine($"128 s stereo heavy flight in {perf.Elapsed.TotalSeconds:F3} s, {alloc} B allocated in loop, total check {watch.Elapsed.TotalSeconds:F3} s");
    }
}
