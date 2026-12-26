using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

public sealed partial class Sortie {
  [Serializable] sealed class Runs { public FlightRun[] runs; }
  [Serializable] sealed class FlightRun {
    public int mode,id,ticks,score,kills,stars,route;
    public int[] controls;
  }
  [Serializable] sealed class Sights { public Sight[] items; }
  [Serializable] sealed class Sight {
    public string name;
    public bool field;
    public int shots,marks,score;
    public string model;
    public int unitId;
    public float reach,width;
    public bool active;
    public int id,tick,port,starboard,hp;
    public float x,y,span,playerX,playerY,angle,flash;
  }

  IEnumerator CheckBatteries(Runs runs,string input){
    var list=JsonUtility.FromJson<Sights>("{\"items\":"+File.ReadAllText(input)+"}").items;
    var end=new WaitForEndOfFrame();
    int index=0,projected=0;
    var root=output;
    output=Path.Combine(root,"boss");
    Directory.CreateDirectory(output);
    rules.Dispose();
    rules=new Rules("");
    rules.Change(1,1);
    selectedId=1;
    Brief();
    var guns=new HashSet<string>();
    foreach(var run in runs.runs){
      if(run.mode!=1)continue;
      Launch(run.id);
      bool checkedGround=false;
      yield return end;
      for(int i=0;i<run.ticks;i++){
        bool wasBoss=frame.boss;
        int k=i/6*3;
        rules.Tick(1d/60,run.controls[k]/10d,run.controls[k+1]/10d,i%6==0&&run.controls[k+2]!=0,0,0,true);
        bool capture=index<list.Length&&list[index].id==run.id&&list[index].tick==i+1;
        bool approach=index<list.Length&&list[index].id==run.id&&list[index].tick<=i+181;
        if(i%60==0||frame.boss||wasBoss||approach)Present(1f/60,wasBoss);
        if(!frame.boss&&i%60==0){
          foreach(var u in frame.units){
            if(u.model!="fort"&&u.model!="twinMG"&&u.model!="director")continue;
            var swivel=active[u.id].GetComponent<FlightPose>().turret;
            float yaw=(u.angle-u.aimAngle)*Mathf.Rad2Deg;
            if(!swivel||Mathf.Abs(Mathf.DeltaAngle(swivel.localEulerAngles.y,yaw))>.1f)
              throw new Exception("Gun alignment "+u.model);
            if(u.y>140&&u.y<600&&Mathf.Abs(yaw)>12&&guns.Add(u.model)){
              yield return end;
              Photograph(u.model);
              Debug.Log($"NATIVE_GUN {u.model} id={run.id} yaw={yaw:F1} tick={i+1}");
            }
          }
        }
        if(frame.boss&&!checkedGround&&i>=selected.duration*60+245){
          checkedGround=true;
          if((lastBoss.model=="heavy-tank")!=(effects.TreadPairs>0)||
             (lastBoss.model=="mech")!=(effects.Footprints>0)||
             (lastBoss.model=="train")!=effects.OnRails)
            throw new Exception("Ground contact "+run.id);
          Debug.Log($"NATIVE_CONTACT id={run.id} {lastBoss.model} treads={effects.TreadPairs} feet={effects.Footprints} rails={effects.OnRails}");
          if(effects.Footprints>0||effects.TreadPairs>0||effects.OnRails){
            yield return end;
            Photograph("contact"+run.id);
          }
        }
        if(!capture)continue;
        yield return end;
        var expected=list[index++];
        if(Path.GetFileName(expected.name)!=expected.name)throw new Exception("Unsafe filename");
        if(expected.field){
          int shots=frame.shotCount<0?frame.shots.Length:frame.shotCount;
          int marks=selected.marks.Length;
          if(frame.boss||frame.status!="playing"||frame.score!=expected.score||frame.player.hp!=expected.hp||shots!=expected.shots||
             marks!=expected.marks||Mathf.Abs(frame.player.x-expected.playerX)>.01f||
             Mathf.Abs(frame.player.y-expected.playerY)>.01f)
            throw new Exception("Route HUD mismatch "+expected.name);
          Photograph(expected.name);
          Debug.Log($"NATIVE_ROUTE {expected.name} {i+1} shots={shots} marks={marks} score={frame.score} hp={frame.player.hp}");
          continue;
        }
        if(!string.IsNullOrEmpty(expected.model)){
          if((expected.model=="siege"||expected.model=="leader")&&!frame.incoming)
            throw new Exception("HUD over incoming unit "+expected.name);
          bool matched=false;
          foreach(var u in frame.units){
            if(u.id!=expected.unitId)continue;
            matched=u.model==expected.model&&u.hp==expected.hp&&active[u.id].activeInHierarchy&&
              Mathf.Abs(u.x-expected.x)<.01f&&Mathf.Abs(u.y-expected.y)<.01f&&
              Mathf.Abs(u.aimAngle-expected.angle)<.001f&&u.jet.active==expected.active&&
              Mathf.Abs(u.jet.reach-expected.reach)<.01f&&Mathf.Abs(u.jet.width-expected.width)<.01f;
          }
          if(!matched)throw new Exception("Divergent reinforcement "+expected.name);
          Photograph(expected.name);
          Debug.Log($"NATIVE_UNIT {expected.name} {i+1} {expected.model}");
          continue;
        }
        var a=lastBoss;
        if(!frame.boss||a.hp!=expected.hp||a.port!=expected.port||a.starboard!=expected.starboard||
          Mathf.Abs(expected.x-a.x)>.01f||Mathf.Abs(expected.y-a.y)>.01f||Mathf.Abs(expected.span-a.span)>.01f||
          Mathf.Abs(frame.player.x-expected.playerX)>.01f||Mathf.Abs(frame.player.y-expected.playerY)>.01f||
          Mathf.Abs(expected.angle-a.angle)>.001f||Mathf.Abs(expected.flash-a.flash)>.001f)
          throw new Exception("Divergent boss "+expected.name);
        var pose=active[a.id].GetComponent<FlightPose>();
        if(!pose.VerifyBatteries(a.span,a.angle,a.port>0,a.starboard>0))
          throw new Exception("Battery projection "+expected.name);
        projected++;
        int count=(a.port>0?1:0)+(a.starboard>0?1:0);
        if(a.y>=55&&effects.BatteryMarks!=count)throw new Exception("Missing markers "+expected.name);
        if(pose.hit!=(a.flash>.025f))throw new Exception("Stuck flash "+expected.name);
        Photograph(expected.name);
        Debug.Log($"NATIVE_SIGHT {expected.name} {i+1} marks={effects.BatteryMarks} hp={a.hp} port={a.port} starboard={a.starboard}");
      }
      if(frame.status!="won")throw new Exception("Battery replay stopped "+run.id);
      rules.Change();
    }
    output=root;
    if(index!=list.Length)throw new Exception("Missing boss frames");
    Debug.Log($"NATIVE_SIGHTS_OK frames={index} projected={projected}");
  }
  bool automated;
  Dictionary<string,string> testSaves;
  IEnumerator CheckProfiles(){
    testSaves=new Dictionary<string,string>();
    if(profiles.Key!=SaveKey||profiles.Setting("music")!="music")throw new Exception("Legacy keys");
    rules.Change(1,2);
    rules.Change(3,0);
    int parts=menu.parts;
    string key=profiles.Key;
    OpenProfiles();
    renaming=true;pilotInput="长空";ApplyPilot();
    if(key!=profiles.Key||profiles.Available("长空",false))throw new Exception("Pilot rename or duplicate");
    foreach(var name in new[]{"小飞侠","海燕","曙光","云雀","远航","雪松"}){
      OpenProfiles();pilotInput=name;ApplyPilot();
      if(menu.index!=1||menu.plane.gun!=10||menu.parts==parts||profiles.Setting("music")=="music")
        throw new Exception("New pilot inherited progress");
    }
    profiles=Profiles.Read(JsonUtility.ToJson(profiles));
    if(profiles.active!=6||profiles.names.Count!=7)throw new Exception("Pilot persistence");
    SwitchPilot(0);
    if(menu.parts!=parts||menu.index!=2||menu.plane.gun!=11)throw new Exception("Campaign lost");
    SwitchPilot(1);
    if(menu.index!=1||menu.plane.gun!=10)throw new Exception("Campaign cross-write");
    OpenProfiles();
    yield return new WaitForEndOfFrame();
    Photograph("profiles");
    CloseProfiles();
    testSaves=null;
    profiles=new Profiles();
    rules.Dispose();rules=new Rules("");selectedId=1;Brief();
    Debug.Log("NATIVE_PROFILES_OK legacy, rename, duplicate, 7 pilots, reload, progression and equipment");
  }
  long hudBegin,hudEnd;
  string output;
  void Photograph(string name) {
    var image=new Texture2D(Screen.width,Screen.height,TextureFormat.RGB24,false);
    image.ReadPixels(new Rect(0,0,Screen.width,Screen.height),0,0);
    if(name=="fall"||name=="bomb300"||name=="flame"){
      int field=0;
      for(int y=100;y<image.height-120;y+=36)for(int x=90;x<image.width-90;x+=37){
        var rgb=image.GetPixel(x,y);
        if(rgb.g>rgb.b*1.08f&&rgb.r>rgb.b*1.08f)field++;
      }
      if(field<220)throw new Exception($"Ground missing {name} field={field}");
      Debug.Log($"NATIVE_FIELD {name} field={field}");
    }
    image.Apply();
    File.WriteAllBytes(Path.Combine(output,name+".jpg"),image.EncodeToJPG(93));
    Destroy(image);
  }
  IEnumerator CheckHarbor(){
    var end=new WaitForEndOfFrame();
    rules.Dispose();
    rules=new Rules("{\"mode\":1,\"standard\":{\"7\":{\"stars\":1,\"seconds\":50,\"score\":1}}}");
    Launch(8);
    yield return end;
    for(int tick=1;tick<=750;tick++){
      rules.Tick(1d/60,-600,710,false,0,0,true);
      Present(1f/60,false);
      if(tick==750){
        if(frame.pickups.Length==0)throw new Exception("Supply drop missing");
        yield return end;
        Photograph("canopy");
        break;
      }
      if(tick!=300&&tick!=400&&tick!=450&&tick!=550)continue;
      var sub=Array.Find(frame.units,u=>u.model=="submarine");
      if(sub.model==null||!active.TryGetValue(sub.id,out var vessel)||!vessel.activeInHierarchy)
        throw new Exception("Missing submarine "+tick);
      var pose=vessel.GetComponent<FlightPose>();
      if(!pose.hull||!pose.trace||pose.trace.enabled!=(sub.dive>0)||
          Mathf.Abs(pose.hull.localPosition.y+25*sub.dive)>.01f||
          (tick==300&&sub.dive!=0)||(tick==450&&sub.dive!=1))
        throw new Exception("Submarine pose "+tick);
      yield return end;
      if(sub.dive==1&&!pose.trace.isVisible)throw new Exception("Submarine trace culled");
      Photograph("sub"+tick);
      Debug.Log($"NATIVE_SUB {tick} id={sub.id} x={sub.x:F2} y={sub.y:F2} dive={sub.dive:F3} trace={pose.trace.isVisible}");
    }
    rules.Dispose();rules=new Rules("");selectedId=1;Brief();
  }
  IEnumerator CheckSettings(){
    var end=new WaitForEndOfFrame();
    string save=rules.Save();
    settingsOpen=true;
    yield return end;
    Photograph("settings");
    SelectSetting(0,3);SelectSetting(1,1);SelectSetting(2,2);
    SelectSetting(3,2);SelectSetting(4,3);SelectSetting(5,1);ToggleMusic();
    if(quality!=3||!leftBomb||shakeGain!=0||music||effectsLevel!=3||musicLevel!=2||radioLevel!=1)
      throw new Exception("Settings isolation");
    yield return end;
    Photograph("settingsMuted");
    ToggleMusic();
    if(!music||CurrentSetting(3)!=2||effectsLevel!=3)throw new Exception("Volume restore");
    SelectSetting(0,1);SelectSetting(1,0);SelectSetting(2,0);SelectSetting(3,5);SelectSetting(4,4);SelectSetting(5,4);
    if(releaseRequest!=null)throw new Exception("Unexpected automatic check");
    ReadRelease(200,"{\"version\":\""+Application.version+"\",\"hasReleasePage\":false}");
    if(releasePage!=null||releaseMessage!="当前已是最新版本")throw new Exception("Current version");
    ReadRelease(200,"{\"version\":\"2.99.99\",\"hasReleasePage\":true}");
    if(releasePage!=null||releaseMessage!="当前已是最新版本")throw new Exception("Older version");
    var local=Version.Parse(Application.version);
    string next=new Version(local.Major,local.Minor,local.Build+9).ToString();
    ReadRelease(200,"{\"version\":\""+next+"\",\"hasReleasePage\":true,\"url\":\"https://example.invalid\"}");
    if(releasePage!=ReleaseRoot+"releases/"+next+"/index.html")throw new Exception("Release destination");
    yield return end;
    Photograph("settingsNewer");
    ReadRelease(200,"{\"version\":\""+next+"\",\"hasReleasePage\":false}");
    if(releasePage!=null||!releaseMessage.Contains("下载暂未开放"))throw new Exception("Unpublished package");
    yield return end;
    Photograph("settingsPending");
    ReadRelease(200,"{\"version\":\""+next+"\"}");
    if(releasePage!=null||!releaseMessage.Contains("下载暂未开放"))throw new Exception("Missing page flag");
    foreach(string invalid in new[]{"bad","{}","{\"version\":\"3.1\"}","{\"version\":\"3.1.0-beta\"}","{\"version\":\"3.1.0.1\"}"}){
      ReadRelease(200,invalid);
      if(releasePage!=null||releaseMessage!="无法识别版本信息")throw new Exception("Invalid manifest");
    }
    ReadRelease(404,null);
    if(releaseMessage!="未找到版本清单")throw new Exception("Missing manifest");
    ReadRelease(403,null);
    if(releaseMessage!="检查受限，请稍后再试")throw new Exception("Access denied");
    ReadRelease(429,null);
    if(releaseMessage!="检查受限，请稍后再试")throw new Exception("Rate limit");
    ReadRelease(0,null);
    if(releaseMessage!="无法连接更新服务，请稍后重试")throw new Exception("Offline");
    if(Environment.GetEnvironmentVariable("REEF_CHECK_RELEASE")=="1"){
      CheckRelease();
      var pending=releaseRequest;
      CheckRelease();
      if(releaseRequest!=pending)throw new Exception("Duplicate version check");
      while(releaseRequest!=null)yield return end;
      yield return end;
      Photograph("settingsLive");
      Debug.Log("NATIVE_RELEASE "+releaseMessage);
    }
    CloseSettings();
    if(settingsOpen||releaseRequest!=null||save!=rules.Save())throw new Exception("Settings changed progress");
    Debug.Log("NATIVE_SETTINGS_OK version="+Application.version);
  }
  // Opt-in local player smoke run. It never writes to the player's save.
  IEnumerator CheckPlayer(){
    automated=true;
    Application.logMessageReceived+=(message,stack,type)=>{
      if(type==LogType.Exception||type==LogType.Error)Application.Quit(3);
    };
    output=Environment.GetEnvironmentVariable("REEF_CHECK_DIR");
    if(string.IsNullOrEmpty(output)||!Directory.Exists(output)){Application.Quit(2);yield break;}
    var end=new WaitForEndOfFrame();
    yield return end;yield return end;
    if(Environment.GetEnvironmentVariable("REEF_REALTIME")=="pilot"){
      testSaves=new Dictionary<string,string>();
      automated=false;
      StartOpening();
      float pilotDeadline=Time.realtimeSinceStartup+150;
      var previous=page;
      while(Time.realtimeSinceStartup<pilotDeadline){
        yield return end;
        bool down=Input.GetMouseButtonDown(0),up=Input.GetMouseButtonUp(0);
        if(previous!=page||down||up||Input.anyKeyDown)
          Debug.Log($"NATIVE_INPUT {page} down={down} up={up} pos={Input.mousePosition} time={frame?.time:F2} bombs={frame?.player.bombs}");
        previous=page;
      }
      Debug.Log("NATIVE_PILOT_END "+page+" isolated saves="+testSaves.Count);
      Application.Quit(0);
      yield break;
    }
    if(Environment.GetEnvironmentVariable("REEF_REALTIME")=="opening"){
      string initial=rules.Save();
      bool capture=Environment.GetEnvironmentVariable("REEF_CAPTURE_OPENING")=="1";
      StartOpening();
      for(int i=0;i<200&&openingTime>=0;i++){
        AdvanceOpening(1f/60,false);
        yield return end;
        if(capture&&i%3==0)Photograph("frame"+i.ToString("000"));
        if(i==29||i==64||i==106||i==145||i==182)Photograph("opening"+i);
      }
      if(openingTime>=0||page!=Page.Briefing||cam.fieldOfView!=29)throw new Exception("Opening did not settle");
      Photograph("briefing");
      StartOpening();
      AdvanceOpening(1f/60,true);
      if(!openingSkipped)throw new Exception("Opening input was not consumed");
      yield return end;
      if(openingTime>=0||page!=Page.Briefing||rules.Save()!=initial)throw new Exception("Opening skip changed briefing");
      Debug.Log("NATIVE_OPENING_OK complete, skip, save unchanged");
      Application.Quit(0);
      yield break;
    }
    Photograph("briefing");
    if(Environment.GetEnvironmentVariable("REEF_REALTIME")=="speech"){
      Launch(1);
      sound.Music(false);
      sound.Levels(0,0);
      CheckDispatches();
      for(int sender=0;sender<3;sender++){
        int speechStart=sound.SpeechFrames;
        sound.Speak(sender,sender==0?SpokenOrder(0,voices[0]):sender==1?spokenField[9]:spokenReports[0],.8f);
        float deadline=Time.realtimeSinceStartup+4;
        while(sound.SpeechFrames-speechStart<12000 && Time.realtimeSinceStartup<deadline)yield return end;
        if(sound.SpeechFrames-speechStart<12000)throw new Exception("Speech output missing "+sender);
        if(sender==0){
          sound.Pause(true);
          yield return end;yield return end;
          int atPause=sound.SpeechFrames;
          for(int i=0;i<6;i++)yield return end;
          if(sound.SpeechFrames!=atPause)throw new Exception("Paused radio advanced");
          sound.Pause(false);
        }
        float audible=Time.realtimeSinceStartup+1.9f;
        while(Time.realtimeSinceStartup<audible)yield return end;
        Debug.Log("NATIVE_SPEECH sender="+sender+" frames="+(sound.SpeechFrames-speechStart));
        sound.CancelSpeech();
      }
      yield return end;yield return end;
      int atMute=sound.SpeechFrames;
      sound.Speak(1,"无线电静音",0);
      for(int i=0;i<32;i++)yield return end;
      if(sound.SpeechFrames!=atMute)throw new Exception("Muted radio advanced");
      Debug.Log("NATIVE_SPEECH_OK");
      Application.Quit(0);
      yield break;
    }
    if(Environment.GetEnvironmentVariable("REEF_REALTIME")=="operations"){
      yield return CheckOperations();
      Application.Quit(0);
      yield break;
    }
    if(Environment.GetEnvironmentVariable("REEF_REALTIME")=="settings"){
      yield return CheckSettings();
      yield return CheckProfiles();
      Application.Quit(0);
      yield break;
    }
    yield return CheckHarbor();
    yield return CheckProfiles();
    if(Environment.GetEnvironmentVariable("REEF_REALTIME")=="harbor"){
      Debug.Log("NATIVE_HARBOR_OK");
      Application.Quit(0);
      yield break;
    }
    rules.Dispose();
    rules=new Rules("{\"mode\": 2, \"veteran\": {\"1\": {\"stars\": 3, \"score\": 17000, \"seconds\": 85}, \"2\": {\"stars\": 3, \"score\": 17000, \"seconds\": 85}, \"3\": {\"stars\": 3, \"score\": 17000, \"seconds\": 85}, \"4\": {\"stars\": 3, \"score\": 17000, \"seconds\": 85}, \"5\": {\"stars\": 2, \"score\": 17000, \"seconds\": 85}}, \"hangar\": {\"parts\": 208, \"wave\": 2, \"best\": 5350, \"paints\": [1]}}");
    rules.Change(4,1);
    selectedId=5;
    SetWorld();SetHero();Preview();
    yield return end;
    Photograph("coal");
    rules.Dispose();
    rules=new Rules("");
    selectedId=1;
    Brief();
    yield return CheckSettings();
    Hangar();
    yield return end;yield return end;
    Photograph("hangar");
    workshopSupports=true;
    yield return end;
    Photograph("support");
    Change(2,2);
    LeaveBay();
    if(menu.equipped!=0||menu.active!=0)throw new Exception("Preview committed");

    Brief();OpenMap();
    yield return end;
    Photograph("map");
    side=true;
    Pick(14);
    yield return end;
    Photograph("side14");
    Hangar();
    yield return end;
    LeaveBay();
    yield return end;
    if(page!=Page.Map||!side||selectedId!=14)throw new Exception("Map return");
    side=false;Pick(22);
    yield return end;
    Photograph("map22");
    Pick(menu.daily);
    yield return end;
    Photograph("daily");
    selectedId=1;Brief();
    Launch(1);
    yield return end;
    WorldCheck.CheckSections(world);
    WorldCheck.Run(world);
    var crater=new Cue{type="blast",x=0,y=350,size=220,ground=true};
    world.Excavate(crater,0);
    world.Draw(0,0);
    Mesh patch=null;
    foreach(var filter in world.GetComponentsInChildren<MeshFilter>()){
      if(filter.sharedMesh.name=="Excavated ground"&&filter.sharedMesh.vertexCount>0)patch=filter.sharedMesh;
    }
    if(!patch)throw new Exception("Missing relief geometry");
    var before=patch.vertices;
    float bottom=100,lip=0;
    foreach(var point in before)if(Mathf.Abs(point.x)<65&&Mathf.Abs(point.z-44)<80){
      bottom=Mathf.Min(bottom,point.y);
      lip=Mathf.Max(lip,point.y);
    }
    if(bottom>14||lip<25)throw new Exception($"Flat ground {bottom} {lip}");
    world.Excavate(crater,0);
    world.Draw(0,1);
    var again=patch.vertices;
    if(again.Length!=before.Length)throw new Exception("Duplicate ground");
    for(int i=0;i<before.Length;i++)if((before[i]-again[i]).sqrMagnitude>.0001f)throw new Exception("Repeated impact changed mesh");
    world.Draw(10240,2);
    if(patch.vertexCount!=0)throw new Exception("Stale relief");
    world.Draw(0,3);
    Debug.Log($"NATIVE_MESH_OK base=24 bottom={bottom:F2} lip={lip:F2} vertices={before.Length} repeated, loop reset");
    departure=.5f;DepartureView();yield return end;Photograph("launch");
    FlightView();
    for(int i=0;i<14;i++) {
      Advance(1f/60,0,0,false,1,0,false);
      yield return end;
    }
    if(frame.player.renderBank<.4f)throw new Exception("Right bank");
    Photograph("bank");
    for(int i=0;i<30;i++)Advance(1f/60,frame.player.x,frame.player.y,false,0,0,false);
    if(Mathf.Abs(frame.player.renderBank)>.02f)throw new Exception("Return to level");
    Pause();
    if(frame.debrief==null||frame.debrief.seconds!=Mathf.FloorToInt(frame.time)||
       string.IsNullOrEmpty(frame.debrief.sideReport))throw new Exception("Missing pause snapshot");
    yield return end;Photograph("pause");Resume();
    int lowArmor=0;
    for(int i=0;i<9000&&frame.status=="playing";i++){
      rules.Tick(1d/60,0,650,false,0,0,true);
      if(frame.player.hp==1 && ++lowArmor==25){
        Present(1f/60,frame.boss);
        yield return end;
        Photograph("lowArmor");
        Debug.Log($"NATIVE_DANGER hp={frame.player.hp} tick={i+1} flash={hurtAge:F2}");
      }
    }
    if(frame.status!="lost")throw new Exception("Expected loss");
    Present(1f/60,true);
    page=Page.Result;
    yield return end;
    Photograph("loss");
    RescueFlight();
    if(!hero.activeSelf||frame.status!="playing"||frame.player.hp<1)throw new Exception("Rescue");
    yield return end;Photograph("rescue");
    Debug.Log("NATIVE_UI_OK map return, preview, roll, pause, loss, rescue");
    rules.Dispose();
    rules=new Rules("{\"mode\":0,\"training\":{\"1\":{\"stars\":1,\"score\":1,\"seconds\":50},\"2\":{\"stars\":1,\"score\":1,\"seconds\":50}}}");
    Launch(3);
    if(selected.id!=3)throw new Exception("Field replay locked");
    bool probed=false;
    for(int i=1;i<=90;i++){
      rules.Tick(1d/60,72,639,false,0,0,true);
      Present(1f/60,false);
      if(i<60)continue;
      foreach(var cue in frame.events)if(cue.type=="strafe"){
        probed=true;
        Debug.Log($"NATIVE_FIELD tick={i} x={cue.x} y={cue.y}");
      }
      if(!probed)continue;
      yield return end;
      Photograph("fieldClear");
      break;
    }
    if(!probed)throw new Exception("Missing field probe");
    rules.Dispose();
    rules=new Rules("{\"mode\":1,\"standard\":{\"7\":{\"stars\":1,\"seconds\":50,\"score\":1},\"13\":{\"stars\":1,\"seconds\":50,\"score\":1}}}");
    Launch(1);
    yield return end;
    for(int i=1;i<=101;i++){
      rules.Tick(1d/60,i>2?230:0,650,i==2||i==34||i==66,0,0,true);
      Present(1f/60,false);
      if(i==14){
        if(frame.bombs.Length!=1)throw new Exception("Missing bomb");
        var b=frame.bombs[0];
        if(Mathf.Abs(b.x)>1||frame.player.x<100||Mathf.Abs(b.y+b.vy*b.life-350)>.1f)
          throw new Exception("Bomb followed aircraft");
      }
      if(i==101&&(frame.player.bombs>0||frame.bombs.Length>0))throw new Exception("Bomb supply mismatch");
      if(i==1||i==14||i==101){
        yield return end;
        Photograph(i==1?"sightReady":i==14?"sightDrop":"sightEmpty");
      }
    }
    Debug.Log("NATIVE_AIM_OK ready, fixed drop, empty");
    foreach(int id in new[]{1,8,14}){
      Launch(id);
      yield return end;
      string tag=id==1?"bomb":id==8?"water":"snow";
      int hit=-1,fall=-1,crash=-1,fallId=-1,split=-1;
      float secondX=0,secondNorth=0;
      float north=0;
      for(int tick=1;tick<=(id==14?390:1000);tick++){
        int splashes=effects.Splashes;
        bool was=frame.boss;
        rules.Tick(1d/60,0,650,tick==1,0,0,true);
        Present(1f/60,was);
        if(hit<0)foreach(var e in frame.events)if(e.type=="blast"){
          hit=tick;
          north=frame.distance-e.y;
          if(hit!=29||e.ground!=(id!=8)||Mathf.Abs(e.y-350)>.01f)throw new Exception("Blast mismatch "+tag);
        }
        if(id==1&&(tick==1||tick==225)){
          yield return end;
          Photograph(tick==1?"bombAim":"approach");
        }
        if(hit<0)continue;
        int age=tick-hit;
        if(age==0||age==180){
          bool carved=world.CraterVertices>0&&world.CraterDepth>6&&world.CraterLip>1;
          Debug.Log($"NATIVE_RELIEF {tag} age={age} depth={world.CraterDepth:F2} lip={world.CraterLip:F2} samples={world.CraterVertices}");
          if(id==8?world.CraterVertices!=0:!carved)throw new Exception("Impact relief "+tag);
        }
        if(age==180&&id!=8){
          var camera=cam.transform;
          var pos=camera.position;var rotation=camera.rotation;float size=cam.orthographicSize;
          var target=FlightSpace.At(0,frame.distance-north,24);
          camera.rotation=Quaternion.Euler(29,26,0);
          camera.position=target-camera.forward*580;
          cam.orthographicSize=116;
          hero.SetActive(false);effects.gameObject.SetActive(false);
          yield return end;
          Photograph(tag+"Relief");
          effects.gameObject.SetActive(true);hero.SetActive(true);
          camera.SetPositionAndRotation(pos,rotation);cam.orthographicSize=size;
        }
        if(age<=356){
          if(id==8 ? effects.Craters!=0 : !effects.HasCrater(0,frame.distance-north))
            throw new Exception("Ground anchor "+tag+" "+age+" "+effects.Craters);
          if(age==0||age==30||age==90||age==180||age==270||age==300){
            yield return end;
            Photograph(tag+age);
          }
        }
        if(id==14&&tick>=313&&tick<=390){
          if(tick==313){
            foreach(var e in frame.events)if(e.type=="crash"&&e.ground&&e.kind=="fighter"){
              secondX=e.x;secondNorth=frame.distance-e.y;
            }
            if(Mathf.Abs(frame.distance-secondNorth-711.21944f)>.01f)throw new Exception("Missing snow impact");
          }
          float secondY=frame.distance-secondNorth;
          if(effects.HasCrater(secondX,secondY)!=(secondY<=800+27*1.16f*1.35f*1.08f))throw new Exception("Second snow crater "+tick);
        }
        if(age==357&&effects.HasCrater(0,frame.distance-north))throw new Exception("Expired crater retained");
        if(id==8){
          foreach(var e in frame.events){
            if(split<0&&e.type=="explode"&&e.kind=="fighter"&&!e.falling)split=tick;
          }
          if(split>0&&tick==split+8){yield return end;Photograph("airBreakup");}
          if(fall<0)foreach(var a in frame.units)
            if(a.kind=="bomber"&&a.fall>.5f&&a.y>90&&a.y<620){fall=tick;fallId=a.id;break;}
          if(fall>0&&crash<0)foreach(var e in frame.events)
            if(e.type=="crash"&&e.source==fallId&&e.kind=="bomber"&&!e.ground){crash=tick;break;}
          if(tick==crash&&(effects.Craters!=0||effects.Splashes<=splashes))throw new Exception("Sea crash");
          if(tick==fall||tick==crash||(crash>0&&(tick==crash+30||tick==crash+46))){
            yield return end;
            Photograph(tick==fall?"seaFall":tick==crash?"seaCrash":tick==crash+30?"seaSpray":"seaFoam");
            if(tick==crash+46)break;
          }
          continue;
        }
        if(id!=1)continue;
        if(fall<0)foreach(var a in frame.units)
          if(age>357&&a.kind=="fighter"&&a.fall>.46f&&a.y>=150&&a.y<=600){fall=tick;fallId=a.id;break;}
        if(fall>0&&tick>fall&&crash<0)foreach(var e in frame.events)
          if(e.type=="crash"&&e.source==fallId&&e.ground&&e.y<690){crash=tick;break;}
        if(tick==crash&&effects.Craters<1)throw new Exception("Missing crash crater");
        if(tick==fall||tick==crash||(crash>0&&tick==crash+46)){
          yield return end;
          Photograph(tick==fall?"fall":tick==crash?"crash":"wreck");
          if(tick==crash+46)break;
        }
      }
      if(hit!=29||(id!=14&&(fall<0||crash<=fall)))throw new Exception($"Impact timing {tag} {hit} {fall} {crash}");
      Debug.Log($"NATIVE_IMPACT {tag} tick={hit} anchor=357 fall={fall} crash={crash}");
    }
    rules.Dispose();
    rules=new Rules("");
    selectedId=1;
    Brief();
    foreach(var weapon in new[]{"flame","laser","wing","tail"}){
      rules.Dispose();
      rules=new Rules("{\"hangar\":{\"mounted\":[\""+weapon+"\"]}}");
      Launch(1);
      for(int i=1;i<=461;i++){
        rules.Tick(1d/60,0,650,false,0,0,true);
        Present(1f/60,false);
        if(frame.support.weapon!=weapon)throw new Exception("Missing support "+weapon);
        if(weapon=="wing")foreach(var u in frame.units)
          if(u.kind=="wingman" && Mathf.Abs(u.angle-u.bank*.46f)>.0001f)
            throw new Exception("Wing bank mismatch");
        if(i==461||(weapon=="laser"&&i==1)){
          yield return end;
          Photograph(weapon+(i==1?"Pulse":""));
        }
      }
    }
    rules.Dispose();
    rules=new Rules("");
    selectedId=1;
    Brief();
    Debug.Log("NATIVE_SUPPORT_OK flame, laser, wing, tail");
    var probe=new FlightFrame{time=1,events=new Cue[1]};
    effects.ResetFlight();
    effects.Draw(probe,1f/60);
    int empty=effects.SpriteCount;
    probe.events[0]=new Cue{type="strafe",x=72,y=387,size=12};
    effects.ResetFlight();
    effects.Draw(probe,1f/60);
    if(effects.SpriteCount!=empty)throw new Exception("Strafe in empty field emitted sparks");
    effects.ResetFlight();
    effects.SurfaceStrike(72,387);
    effects.Draw(probe,1f/60);
    if(effects.SpriteCount<=empty)throw new Exception("Missing surface hit feedback");
    Debug.Log($"NATIVE_STRAFE_OK empty={empty} impact={effects.SpriteCount}");
    effects.ResetFlight();
    var stop=new FlightFrame{distance=300,events=new Cue[1]};
    for(int i=0;i<80;i++){
      stop.time=i;
      stop.events[0]=new Cue{type=i==0?"blast":"explode",ground=true,x=420-i*9,y=330,size=33};
      effects.Draw(stop,.15f);
      if(effects.Craters!=1||!effects.HasCrater(420,330))throw new Exception("Stationary crater evicted");
    }
    effects.ResetFlight();
    Debug.Log("NATIVE_STOP_OK 12 seconds + 79 impacts");
    string path=Path.Combine(output,"replays.json");
    if(!File.Exists(path)){Application.Quit(0);yield break;}
    var runs=JsonUtility.FromJson<Runs>(File.ReadAllText(path));
    int passed=0,errors=0;
    string pace=Environment.GetEnvironmentVariable("REEF_REALTIME");
    // Compare submission waits using an isolated replay and the same input.
    // This override never applies to normal play.
    if(pace=="cap21")QualitySettings.vSyncCount=0;
    Debug.Log($"NATIVE_PACING sync={QualitySettings.vSyncCount} limit={Application.targetFrameRate}");
    string sights=Path.Combine(output,"targets.json");
    if(File.Exists(sights)) {
      yield return CheckBatteries(runs,sights);
      if(pace=="compare"){Application.Quit(0);yield break;}
      rules.Dispose();rules=new Rules("");selectedId=1;Brief();
    }
    var seenModels=new HashSet<string>();
    foreach(var run in runs.runs) {
      if(run.mode!=menu.index) rules.Change(1,run.mode);
      Launch(run.id,run.route);
      if(run.route==4&&(!frame.assault||frame.practice))throw new Exception("Missing assault "+run.id);
      yield return end;
      if(run.mode==0)WorldCheck.CheckSections(world);
      bool live=pace=="focus"&&run.mode==1&&(run.id==3||run.id==14||run.id==21||run.id==22)||pace=="all"||pace==run.id.ToString()||(pace=="standard"&&run.mode==1&&(run.id==14||run.id==21||run.id==22))
        ||(pace=="cap21"&&run.mode==1&&run.id==21);
      var samples=new List<float>(live?run.ticks:0);
      var metrics=live?new FrameTiming[1]:null;
      ulong stamp=0;
      int measured=0;
      double peakRender=0,peakPresentWait=0,peakGpu=0;
      int gen=GC.CollectionCount(0),fallback=0;
      long allocated=0;
      double maxRules=0,maxPresent=0,maxHud=0,maxLoop=0;
      int longLoops=0;
      var slow=new List<string>();
      double hz=1000.0/System.Diagnostics.Stopwatch.Frequency;
      int stride=live?1:run.route==4?24:60;
      int resized=0;
      bool marked=false,charged=false,displayedBoss=false,bossFramed=false;
      for(int i=0;i<run.ticks;i++){
        int k=i/6*3;
        long begin=live?System.Diagnostics.Stopwatch.GetTimestamp():0;
        long bytes=live?GC.GetAllocatedBytesForCurrentThread():0;
        rules.Tick(1d/60,run.controls[k]/10d,run.controls[k+1]/10d,i%6==0&&run.controls[k+2]!=0,0,0,true);
        // Keep the real wing path through the formation pass, turn and loss.
        bool bayPass=!live&&run.mode==1&&run.id==8&&run.route==4&&i>=1160&&i<=1300;
        if(i%stride==0||i==run.ticks-1||bayPass){

          long rulesAt=live?System.Diagnostics.Stopwatch.GetTimestamp():0;
          Present(1f/60,displayedBoss);
          displayedBoss=frame.boss;
          long drawAt=live?System.Diagnostics.Stopwatch.GetTimestamp():0;
          if(live){
            maxRules=Math.Max(maxRules,(rulesAt-begin)*hz);
            maxPresent=Math.Max(maxPresent,(drawAt-rulesAt)*hz);
            allocated+=GC.GetAllocatedBytesForCurrentThread()-bytes;
            if(frame.shotCount<0)fallback++;
          }
          if(live)FrameTimingManager.CaptureFrameTimings();
          yield return end;
          if(live&&i>2){
            // An end-of-frame coroutine and Unity's frame clock do not share the same
            // interval. Keep the original frame metric and time the actual loop as well.
            long endAt=System.Diagnostics.Stopwatch.GetTimestamp();
            double loop=(endAt-begin)*hz;
            double hud=hudBegin>=drawAt&&hudEnd>=hudBegin?(hudEnd-hudBegin)*hz:0;
            maxHud=Math.Max(maxHud,hud);
            maxLoop=Math.Max(maxLoop,loop);
            if(loop>50.5)longLoops++;
            float delta=Time.unscaledDeltaTime*1000;
            samples.Add(delta);
            // Returned timings are delayed. Count distinct frames only and
            // never attribute a late GPU sample to the current simulation tick.
            if(FrameTimingManager.GetLatestTimings(1,metrics)>0 && metrics[0].frameStartTimestamp>stamp){
              var m=metrics[0];
              stamp=m.frameStartTimestamp;
              if(i>10){
                measured++;
                peakRender=Math.Max(peakRender,m.cpuRenderThreadFrameTime);
                peakPresentWait=Math.Max(peakPresentWait,m.cpuMainThreadPresentWaitTime);
                peakGpu=Math.Max(peakGpu,m.gpuFrameTime);
                if(m.cpuFrameTime>50.5||m.gpuFrameTime>50.5)
                  slow.Add($"NATIVE_TIMING {run.id} readAt={i} cpu={m.cpuFrameTime:F2} render={m.cpuRenderThreadFrameTime:F2} wait={m.cpuMainThreadPresentWaitTime:F2} gpu={m.gpuFrameTime:F2}");
              }
            }
            if(delta>50.5f||loop>50.5){
              string tag=delta>50.5f?"NATIVE_STALL":"NATIVE_LOOP";
              slow.Add($"{tag} {run.id} tick={i} ms={delta:F2} rules={(rulesAt-begin)*hz:F2} present={(drawAt-rulesAt)*hz:F2} gc={GC.CollectionCount(0)-gen} shots={frame.shots.Length} loop={loop:F2} hud={hud:F2} fx={effects.SpriteCount}");
            }
            gen=GC.CollectionCount(0);
            if(Screen.width!=1920||Screen.height!=1080)resized++;
          }
          if(frame.boss&&(!live||i%60==0)){
            foreach(var unit in frame.units){
              if(unit.kind!="boss")continue;
              var pose=active[unit.id].GetComponent<FlightPose>();
              if(!pose.VerifyBatteries(unit.span,unit.angle,unit.port>0,unit.starboard>0))
                throw new Exception("Battery mesh state "+run.id+" at "+i);
            }
          }
          if(run.mode==0&&frame.boss&&!charged){
            foreach(var unit in frame.units){
              if(unit.kind!="boss")continue;
              if(unit.span<=0||unit.capacity<=0||(unit.port>0)!=unit.left||(unit.starboard>0)!=unit.right)
                throw new Exception("Invalid battery state "+run.id);
              if(unit.charge<.23f)continue;
              Photograph("charge"+run.id);
              charged=true;
              break;
            }
          }
          if(!live&&run.mode==1){
            foreach(var u in frame.units){
              if((u.model=="infantry"||u.model=="vacantMG")&&u.y>120&&u.y<660){
                var actor=active[u.id].GetComponent<FlightPose>();
                if(!actor||(u.model=="infantry"? !actor.hull||!actor.stepL||!actor.stepR : !actor.turret||actor.HasCrew))throw new Exception("Ground model "+u.model);
                string phase=u.model=="vacantMG"?"vacant":u.driveSpeed>0?"running":u.charge>0?"aiming":"cover";
                if(seenModels.Add(phase)){
                  Photograph("ground-"+phase);
                  var camera=cam.transform;
                  var pos=camera.position;var rotation=camera.rotation;float size=cam.orthographicSize;
                  camera.rotation=Quaternion.Euler(38,18,0);
                  camera.position=FlightSpace.At(u.x,u.y,22)-camera.forward*580;
                  cam.orthographicSize=85;
                  yield return end;
                  Photograph("detail-"+phase);
                  camera.SetPositionAndRotation(pos,rotation);cam.orthographicSize=size;
                  yield return end;
                  Debug.Log($"NATIVE_GROUND {phase} stage={run.id} x={u.x:F2} y={u.y:F2}");
                }
              }
              if(u.model!="fieldMG"&&u.model!="lamp"&&u.model!="longGun"&&u.model!="roofRocket")continue;
              if(u.y<145||u.y>610||u.roofBroken)continue;
              var pose=active[u.id].GetComponent<FlightPose>();
              if(!pose.turret || Mathf.Abs(Mathf.DeltaAngle(pose.turret.localEulerAngles.y,(u.angle-u.aimAngle)*Mathf.Rad2Deg))>.1f)
                throw new Exception("Battery turn "+u.model);
              if(u.model=="lamp"){
                if(!u.suppressed&&!weatherLayer.enabled)throw new Exception("Unlit lamp");
              }else if(!pose.HasCrew)throw new Exception("Unstaffed "+u.model);
              string key="front-"+u.model+"-"+run.id;
              if(seenModels.Add(key)){
                Photograph(key);
                Debug.Log("NATIVE_FRONT "+key);
              }
            }
          }
          if(!live&&run.route==4){
            foreach(var u in frame.units){
              if(u.y>35&&u.y<690&&(u.model=="roofRocket"||u.model=="twinMG"||u.model=="burner")){
                string part=u.chapel?"chapel":u.model;
                string key="roof-"+part+(u.roofBroken?"-open":"");
                if(seenModels.Add(key)){
                  var camera=cam.transform;
                  var pos=camera.position;var rotation=camera.rotation;float size=cam.orthographicSize;
                  camera.rotation=Quaternion.Euler(36,20,0);
                  camera.position=FlightSpace.At(u.x,u.y,45)-camera.forward*580;
                  cam.orthographicSize=100;
                  yield return end;
                  Photograph(key);
                  camera.SetPositionAndRotation(pos,rotation);cam.orthographicSize=size;
                  yield return end;
                  Debug.Log($"NATIVE_ROOF {key} stage={run.id} hp={u.hp} charge={u.charge:F2}");
                }
              }
              if(u.y<90||u.y>700)continue;
              if(u.model=="diver"&&u.plunge<.25f)continue;
              if(u.model=="ambush"&&u.deploy>.85f)continue;
              if(u.model=="fort"||u.model=="twinMG"||u.model=="burner"||u.model=="director"||u.model=="roofRocket"||
                 u.model=="railEngine"||u.model=="railGun"||u.model=="minelayer"||u.model=="buoy"||
                 u.model=="diver"||u.model=="rangefinder"||u.model=="cutter"||u.model=="ambush"){
                if(seenModels.Add(u.model)){
                  Photograph("unit-"+u.model);
                  Debug.Log($"NATIVE_UNIT {u.model} id={run.id} x={u.x:F2} y={u.y:F2}");
                }
              }
            }
            foreach(var w in frame.warnings){
              if(w.kind=="fuse"&&seenModels.Add("fuse"))Photograph("unit-fuse");
              if(run.id==21&&w.kind=="sweep"&&activeWarning==10&&seenModels.Add("radioSweep"))Photograph("radioSweep");
            }
            if(!string.IsNullOrEmpty(frame.orderResult)&&orderReported&&seenModels.Add("report"+frame.orderResult))
              Photograph("report-"+frame.orderResult);
          }
          if(!live&&!marked&&frame.warnings.Length>0&&frame.warnings[0].progress>.43f){
            Photograph("warning"+run.id);
            marked=true;
          }
          if(!live&&run.mode==1){
            if(i==1200)Photograph("stage"+run.id);
            if(bayPass&&(i==1245||i==1275||i==1300))Photograph("bayPass"+i);
            // A 24-step stride rarely lands on a requested second exactly.
            if(!bossFramed&&frame.boss&&frame.time>=selected.duration+5){
              Photograph("boss"+run.id);
              bossFramed=true;
            }
          }
        }
      }

      if(run.mode==1&&lastBoss.kind=="boss"&&frame.status=="won"){
        for(int n=1;n<=60;n++){
          DrawBossDefeat(n/60f);
          effects.Draw(frame,1f/60);
          if(n==32){
            yield return end;
            Photograph("defeat"+run.id);
          }
        }
      }
      bool ok=frame.status=="won"&&frame.score==run.score&&frame.kills==run.kills&&frame.stars==run.stars;
      if(ok)passed++;else errors++;
      string stats="";
      if(samples.Count>0){
        foreach(var msg in slow)Debug.Log(msg);
          Debug.Log($"NATIVE_METAL {run.id} samples={measured} maxRender={peakRender:F2} maxWait={peakPresentWait:F2} maxGpu={peakGpu:F2}");
        Debug.Log($"NATIVE_PROFILE {run.id} maxRules={maxRules:F2} maxPresent={maxPresent:F2} bytesPerStep={allocated/run.ticks} fallback={fallback} maxHud={maxHud:F2} maxLoop={maxLoop:F2} longLoops={longLoops}");
        samples.Sort();float sum=0;foreach(float v in samples)sum+=v;
        stats=$" RESIZED={resized} FPS={samples.Count*1000/sum:F2} P95={samples[(int)(samples.Count*.95f)]:F2} P99={samples[(int)(samples.Count*.99f)]:F2} MAX={samples[samples.Count-1]:F2} SLOW={samples.FindAll(v=>v>50.5f).Count}/{samples.Count}";
      }
      if(run.route==4)Debug.Log($"NATIVE_ASSAULT {run.mode} {run.id} {ok} medals={frame.newMedals} chain={frame.bestChain}");
      Debug.Log($"NATIVE_FLIGHT {run.mode} {run.id} {ok} {frame.status} {frame.score}/{run.score} {frame.kills}/{run.kills} {frame.stars}/{run.stars}"+stats);
      rules.Change();
      if(run.mode==1&&run.id==22){
        page=Page.Result;
        yield return end;
        Photograph("victory");
      }
      if(!ok)break;
    }
    Debug.Log($"NATIVE_DONE passed={passed} errors={errors}");
    Application.Quit(errors==0?0:1);
  }
}
