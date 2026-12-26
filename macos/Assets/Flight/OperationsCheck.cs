using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

public sealed partial class Sortie {
  int checkStep=-1;
  long checkUpdateAt,checkTickedAt,checkDrawnAt;
  // Use the gameplay Update -> Advance path. End-of-frame only collects
  // timings and queues the next input, never edits meshes after submission.
  void CheckFlightUpdate(){
    checkUpdateAt=System.Diagnostics.Stopwatch.GetTimestamp();
    float t=frame.time;
    Advance(Mathf.Min(.12f,Time.unscaledDeltaTime),415*Mathf.Sin(t*.86f),620+83*Mathf.Sin(t*.95f),
      checkStep==200||checkStep==540,0,0,true);
    checkDrawnAt=System.Diagnostics.Stopwatch.GetTimestamp();
  }
  [System.Runtime.InteropServices.DllImport("libSystem.B.dylib")]
  static extern ulong clock_gettime_nsec_np(int clock);
  // Darwin CLOCK_THREAD_CPUTIME_ID excludes waits and descheduling.
  static double MainCpuMs()=>clock_gettime_nsec_np(16)*1e-6;
  struct LoopTrace {
    public double total,cpu,tick,draw,toUpdate,toHud,hud;
    public int gc;
    public bool focused;
  }
  // Isolate short visual probes from live timing and from campaign scoring.
  IEnumerator CheckKeyScenes(){
    var end=new WaitForEndOfFrame();
    rules.Change(1,1);
    foreach(int id in new[]{6,8,15,19}){
      Launch(id,4);
      bool caught=false;
      for(int tick=0;tick<3900&&frame.status=="playing";tick++){
        // Enter the station from the east to clear the roof volley before
        // the second train arrives. No changes to armour or enemy timing.
        float x=(float)(id==8?465*Math.Sin(tick*.87/60+1):530*Math.Sin(tick/60d+(id==15?2.2:0)));
        bool wasBoss=frame.boss;
        rules.Tick(1d/60,x,id==8?650:649,false,0,0,true);
        foreach(var u in frame.units){
          if((u.model=="buoy"&&u.deploy>=1&&u.charge>0)||(u.model=="railGun"&&u.y>=315)){
            caught=true;break;
          }
        }
        if(tick%20!=0&&!caught)continue;
        Present(1f/60,wasBoss);
        yield return end;
        if(!caught)continue;
        string mark=selected.naval?"mines":"crossing";
        Photograph(mark+id);
        Debug.Log($"NATIVE_CONTACTS {mark} {id} time={frame.time:F3} hp={frame.player.hp}");
        if(!selected.naval)CheckBrake(id);
        if(selected.naval){
          for(int next=0;next<30&&frame.status=="playing";next++){
            Advance(1f/60,x,649,false,0,0,true);
            yield return end;
          }
          Photograph("fuse"+id);
        }
        break;
      }
      if(!caught)throw new Exception("Missing field contact "+id);
    }
    rules.Change(1,3);
  }

  void CheckBrake(int id){
    float dir=id==6?1:-1;
    // Two successive detachments, followed by the maximum coasting travel.
    if(brokenCars.Count!=0)throw new Exception("Expected intact train "+id);
    foreach(var car in frame.units){
      if(car.model=="railEngine"||car.model=="railGun")
        Derail(new Cue{source=car.id,x=car.model=="railEngine"?0:-82*dir,car=car.model});
      if(brokenCars.Count==2)break;
    }
    if(brokenCars.Count!=2)throw new Exception("Missing rolling stock "+id);
    CoastWrecks(new[]{new Actor{model="railGun",x=(-164+25.62f)*dir}});
    float first=brokenCars[0].transform.localPosition.x*dir;
    float rear=brokenCars[1].transform.localPosition.x*dir;
    if(Mathf.Abs(first-rear-82)>.01f||Mathf.Abs(first-25.62f)>.01f)
      throw new Exception("Overlapping train wrecks "+id);
    Debug.Log($"NATIVE_BRAKE_OK {id} gap={first-rear:F2}");
  }

  void CheckDispatches(){
    if(spokenReports.Length!=reports.Length||spokenField.Length!=fieldCalls.Length)
      throw new Exception("Missing spoken reports");
    foreach(var lines in new[]{spokenField,spokenReports})
      foreach(string line in lines)if(string.IsNullOrEmpty(line))throw new Exception("Empty radio order");
    if(SpokenOrder(0,rescueCall)==SpokenOrder(0,voices[0])||
       SpokenOrder(9,noContact)==SpokenOrder(9,voices[9])||
       SpokenOrder(7,weakVolley)==SpokenOrder(7,voices[7]))
      throw new Exception("Wrong spoken order for reused call sign");
    var contact=new FlightFrame{
      status="playing",assault=true,player=new Pilot{hp=4},
      units=Array.Empty<Actor>(),warnings=Array.Empty<WarningMark>()
    };
    foreach(string order in new[]{"intercept","supply","miss"}){
      foreach(int followUp in new[]{24,25,26}){
        ClearRadio();
        contact.time=16;contact.orderResult=order;contact.sabotage="";contact.diverted=false;
        RadioTraffic(contact,false);
        if(callIndex!=(order=="intercept"?4:order=="supply"?10:18))
          throw new Exception("Air report "+order);
        contact.time=28;contact.diverted=followUp==26;
        contact.sabotage=followUp==24?"fuel":followUp==25?"radio":"";
        RadioTraffic(contact,false);
        if(callIndex!=followUp)throw new Exception("Ground report "+order+" "+followUp);
      }
    }
    ClearRadio();
    contact.time=15;contact.warnings=new[]{new WarningMark{kind="fuse"}};
    RadioTraffic(contact,false);
    if(activeWarning!=9)throw new Exception("Missing fuse warning");
    contact.time+=1.1f;contact.warnings[0].kind="sweep";
    RadioTraffic(contact,false);
    if(activeWarning!=10)throw new Exception("Stale fuse warning");
    contact.time+=2;contact.warnings=Array.Empty<WarningMark>();
    RadioTraffic(contact,false);
    if(activeWarning>=0)throw new Exception("Lane not cleared");
    contact.time+=2;contact.warnings=new[]{new WarningMark{kind="sweep"}};
    RadioTraffic(contact,false);
    if(activeWarning!=10)throw new Exception("Repeated sweep missed");
    contact.time+=1;contact.warnings=Array.Empty<WarningMark>();contact.boss=true;
    contact.events=new[]{new Cue{type="chain",kind="mount"}};
    contact.units=new[]{new Actor{kind="boss",capacity=5,port=0,starboard=0}};
    RadioTraffic(contact,true);
    if(callIndex!=19)throw new Exception("Both guns down");
    ClearRadio();
    contact.time=20;contact.boss=false;
    contact.units=new[]{new Actor{id=17,model="roofRocket",hp=4,y=100}};
    contact.events=Array.Empty<Cue>();
    RadioTraffic(contact,false);
    if(emplacementCall!=17||transmission!=fieldCalls[12])throw new Exception("Roof contact");
    contact.time+=.3f;
    contact.events=new[]{new Cue{type="roof",source=17}};
    RadioTraffic(contact,false);
    if(callIndex!=20||emplacementCall!=0||transmission!=fieldCalls[15])throw new Exception("Stale roof order");
    ClearRadio();
    Debug.Log("NATIVE_RADIO_OK 9 pairs of air and ground reports, fuse, repeated sweep and exposed core");
  }

  // Isolated pilots only. Screenshot readback is kept out of measured frames.
  IEnumerator CheckOperations(){
    var end=new WaitForEndOfFrame();
    string history="";
    for(int i=1;i<=22;i++)history+=(i==1?"":",")+"\""+i+"\":{\"stars\":2,\"seconds\":100,\"score\":14000}";
    rules.Dispose();
    rules=new Rules("{\"mode\":3,\"ace\":{"+history+"},\"standard\":{"+history+"}}");
    selectedId=3;
    Brief();
    yield return end;
    Photograph("ace");
    OpenMap();
    yield return end;
    Photograph("orders");
    string before=rules.Save();
    for(int id=1;id<=22;id++){
      Launch(id,5);
      for(int i=0;i<100;i++)Advance(1f/60,0,650,false,0,0,true);
      yield return end;
      if(!frame.practice||!frame.boss||rules.Save()!=before)throw new Exception("Drill save "+id);
      if(id==3||id==21||id==22)Photograph("drill"+id);
    }
    while(frame.status=="playing"&&frame.time<selected.duration+125)Advance(1f/60,0,700,false,0,0,true);
    if(frame.status=="playing"||rules.Save()!=before||frame.reward!=0)throw new Exception("Drill settlement");
    page=Page.Result;
    yield return end;
    Photograph("drillResult");
    OpenReview();
    yield return end;
    if(!reviewOpen||reviewCount<2)throw new Exception("Combat review");
    Photograph("review");
    CloseReview();
    Debug.Log("NATIVE_DRILL_OK 22 bosses, no save or reward, debrief and review");
    yield return CheckKeyScenes();
    CheckDispatches();
    bool repeat=Environment.GetEnvironmentVariable("REEF_REPEAT_21")=="1";
    foreach(int id in repeat?new[]{21,21,21,14,22}:new[]{3,14,21,22}){
      Launch(id);
      if(!frame.assault||menu.index!=3)throw new Exception("Missing ace orders");
      for(int i=0;i<90;i++){
        Advance(1f/60,0,650,false,0,0,true);
        yield return end;
      }
      Photograph("radio"+id);
      for(int i=0;i<15;i++)yield return end;
      int unfocused=0,peakFrame=0,gen=GC.CollectionCount(0);
      float peakDelta=0;
      double maxTick=0,maxDraw=0,maxWait=0,maxGpu=0;
      double hz=1000d/System.Diagnostics.Stopwatch.Frequency;
      var timings=new FrameTiming[1];
      float maxJump=0,maxMove=0,maxDebt=0,sum=0,prior=frame.distance,start=frame.time;
      int over25=0,over33=0,over50=0,streak=0,worst=0;
      var samples=new List<float>(1600);
      var motion=new List<float>(1600);
      var trace=new LoopTrace[1100];
      MainCpuMs();
      for(int i=0;i<1100&&frame.status=="playing";i++){
        int collections=GC.CollectionCount(0);
        double cpu=MainCpuMs();
        long begin=System.Diagnostics.Stopwatch.GetTimestamp();
        checkStep=i;
        yield return end;
        long finish=System.Diagnostics.Stopwatch.GetTimestamp();
        checkStep=-1;
        if(checkUpdateAt<begin||checkTickedAt<checkUpdateAt||checkDrawnAt<checkTickedAt)
          throw new Exception("Missing gameplay Update "+id);
        bool focused=Application.isFocused;
        if(!focused)unfocused++;
        float diff=Time.unscaledDeltaTime*1000;
        if(diff>peakDelta){peakDelta=diff;peakFrame=i;}
        trace[i]=new LoopTrace{
          total=(finish-begin)*hz,cpu=MainCpuMs()-cpu,
          tick=(checkTickedAt-checkUpdateAt)*hz,draw=(checkDrawnAt-checkTickedAt)*hz,
          toUpdate=(checkUpdateAt-begin)*hz,toHud=(hudBegin-checkDrawnAt)*hz,
          hud=(hudEnd-hudBegin)*hz,gc=GC.CollectionCount(0)-collections,focused=focused
        };
        maxTick=Math.Max(maxTick,trace[i].tick);
        maxDraw=Math.Max(maxDraw,trace[i].draw);
        // GPU results can arrive several frames later. Report independent peaks.
        FrameTimingManager.CaptureFrameTimings();
        if(i>10&&FrameTimingManager.GetLatestTimings(1,timings)>0){
          maxWait=Math.Max(maxWait,timings[0].cpuMainThreadPresentWaitTime);
          maxGpu=Math.Max(maxGpu,timings[0].gpuFrameTime);
        }
        if(Screen.width!=1920||Screen.height!=1080||quality!=1)throw new Exception("Native resolution");
        float px=(frame.distance-prior)*1.35f;
        if(px<0)throw new Exception("Scroll reversal");
        if(motion.Count>0)maxJump=Mathf.Max(maxJump,Mathf.Abs(px-motion[motion.Count-1]));
        maxMove=Mathf.Max(maxMove,px);
        prior=frame.distance;
        samples.Add(diff);motion.Add(px);sum+=diff;
        maxDebt=Mathf.Max(maxDebt,Mathf.Abs(sum-1000*(frame.time-start)));
        if(diff>25)over25++;
        if(diff>33.5f)over33++;
        if(diff>50.5f)over50++;
        streak=diff>25?streak+1:0;
        worst=Mathf.Max(worst,streak);
      }
      int n=samples.Count;
      if(n<1)throw new Exception("No real-time samples "+id);
      // End-of-frame intervals can straddle a delta boundary. Log after sampling.
      for(int i=0;i<n;i++){
        var row=trace[i];
        if(row.total<=50.5&&samples[i]<=50.5&&i!=peakFrame)continue;
        Debug.Log($"NATIVE_GAP {id} i={i} dt={samples[i]:F2} loop={row.total:F2} cpu={row.cpu:F2} rules={row.tick:F2} draw={row.draw:F2} toUpdate={row.toUpdate:F2} toHud={row.toHud:F2} hud={row.hud:F2} gc={row.gc} focused={row.focused}");
      }
      Debug.Log($"NATIVE_PEAKS {id} longestFrame={peakFrame} maxRules={maxTick:F2} maxPresent={maxDraw:F2} maxWait={maxWait:F2} maxGPU={maxGpu:F2} gc={GC.CollectionCount(0)-gen}");
      samples.Sort();motion.Sort();
      Debug.Log($"NATIVE_SCROLL {id} ACE N={n} FPS={1000*n/sum:F2} P95={samples[(int)(n*.95f)]:F2} P99={samples[(int)(n*.99f)]:F2} MAX={samples[n-1]:F2} OVER25={over25} OVER33={over33} OVER50={over50} STREAK={worst} MOVE50={motion[n/2]:F3} MOVE99={motion[(int)(n*.99f)]:F3} MAXPX={maxMove:F3} JUMP={maxJump:F3} DEBTMS={maxDebt:F2} UNFOCUSED={unfocused}");
    }
    Debug.Log("NATIVE_OPERATIONS_OK");
  }
}
