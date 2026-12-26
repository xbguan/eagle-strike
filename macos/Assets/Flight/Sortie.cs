using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

public sealed partial class Sortie : MonoBehaviour {
  enum Page { Briefing, Map, Hangar, Playing, Pause, Result }
  Page page;
  Camera cam;
  Light sun;
  FlightFleet fleet;
  FlightAudio sound;
  FlightWorld world;
  FlightEffects effects;
  GameObject bay,hero,railBed;
  readonly List<GameObject> brokenCars=new List<GameObject>(3);
  readonly GameObject[] formation=new GameObject[2];
  Rules rules;
  Mission selected;
  Roster menu => rules.Menu;
  FlightFrame frame => rules.Frame;
  int route,selectedId=1;
  bool music=true,mouse,side;
  float pitch,previousY,shake,departure;
  float hangarYaw,elapsed,settling;
  Vector3 cursor;
  Rect viewport;
  const string SaveKey="reefstrike.campaign.native.v1";
  readonly Dictionary<int,GameObject> active=new Dictionary<int,GameObject>();
  readonly Dictionary<string,Stack<GameObject>> pool=new Dictionary<string,Stack<GameObject>>();
  readonly List<int> removed=new List<int>();
  readonly HashSet<int> seen=new HashSet<int>();
  readonly string[] difficulty={"训练","标准","精英","王牌"};
  bool check;
  [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
  static void Boot() {
    new GameObject("Eagle Strike").AddComponent<Sortie>();
  }
  void Start() {
    check=Array.IndexOf(Environment.GetCommandLineArgs(),"-flightCheck")>=0;
    Application.targetFrameRate=60;
    QualitySettings.vSyncCount=1;
    Application.runInBackground=check;
    cam=Camera.main;
    if(!cam) {
      cam=new GameObject("Flight Camera").AddComponent<Camera>();
      cam.gameObject.AddComponent<AudioListener>();
    }
    cam.clearFlags=CameraClearFlags.SolidColor;
    cam.backgroundColor=new Color(.22f,.33f,.41f);
    cam.allowHDR=false;
    cam.GetUniversalAdditionalCameraData().renderPostProcessing=false;
    sun=FindFirstObjectByType<Light>();
    if(!sun) sun=new GameObject("Sun").AddComponent<Light>();
    sun.type=LightType.Directional;
    sun.shadows=LightShadows.Hard;
    RenderSettings.sun=sun;
    RenderSettings.ambientMode=AmbientMode.Trilight;
    RenderSettings.ambientSkyColor=new Color(.68f,.76f,.91f);
    RenderSettings.ambientEquatorColor=new Color(.54f,.6f,.64f);
    RenderSettings.ambientGroundColor=new Color(.38f,.32f,.23f);
    profiles=check?new Profiles():Profiles.Read(PlayerPrefs.GetString(SaveKey+".pilots",""));
    rules=new Rules(check?"":PlayerPrefs.GetString(profiles.Key,""));
    selectedId=menu.checkpoint;
    fleet=gameObject.AddComponent<FlightFleet>();
    world=new GameObject("Theatre").AddComponent<FlightWorld>();
    sound=new GameObject("Flight audio").AddComponent<FlightAudio>();
    effects=new GameObject("Ordnance").AddComponent<FlightEffects>();
    world.effects=effects;
    world.damageSound=sound.Play;
    PrepareWeather();
    LoadSettings();
    SetupGui();
    ChartArt();
    Brief();
    if(!check)StartOpening();
    Debug.Log("EAGLE_READY "+SystemInfo.graphicsDeviceType+" "+SystemInfo.graphicsDeviceName+" "+Screen.width+"x"+Screen.height+" "+GraphicsSettings.currentRenderPipeline.name);
    if(check) StartCoroutine(CheckPlayer());
  }
  void Save() {
    if(check) {
      if(testSaves!=null)testSaves[profiles.Key]=rules.Save();
      return;
    }
    PlayerPrefs.SetString(profiles.Key,rules.Save());
    PlayerPrefs.SetInt(profiles.Setting("music"),music?1:0);
    PlayerPrefs.Save();
  }
  void OnDestroy() {
    if(sound&&!check)sound.CancelSpeech();
    CloseSettings();
    rules?.Dispose();
    if(weather)Destroy(weather);
    if(weatherMesh)Destroy(weatherMesh);
    if(alert)Destroy(alert);
  }
  void Viewport() {
    float w=Mathf.Min(Screen.width,Screen.height*16f/9),h=w*9/16;
    viewport=new Rect((Screen.width-w)*.5f,(Screen.height-h)*.5f,w,h);
    cam.pixelRect=viewport;
    cam.aspect=16f/9;
  }
  void SetHero() {
    if(hero) Destroy(hero);
    foreach(var wing in formation)if(wing)Destroy(wing);
    hero=fleet.Create("player",menu.active,menu.plane.livery);
    for(int i=0;i<2;i++){formation[i]=fleet.Create("player");formation[i].SetActive(false);}
  }
  void SetWorld() {
    fleet.InHangar=false;
    if(bay) bay.SetActive(false);
    selected=menu.jobs[selectedId-1];
    world.gameObject.SetActive(true);
    world.Select(selected.id,selected.theme,selected.naval);
    effects.SelectSurface(selected.id,selected.naval);
    bool late=selected.theme=="sunset"||selected.theme=="dawn"||selected.theme=="harbor";
    sun.transform.rotation=Quaternion.LookRotation(new Vector3(820,late?-480:-715,-225));
    sun.intensity=selected.theme=="night"?1.05f:1.75f;
    sun.color=late?new Color(1,.76f,.56f):selected.theme=="night"?new Color(.57f,.72f,1):new Color(1,.94f,.83f);
    cam.nearClipPlane=1;
    cam.farClipPlane=3600;
    Viewport();
  }
  void Brief() {
    StopTrack();
    ClearRadio();
    fromMap=assaultSelected=false;
    if(menu.jobs[selectedId-1].access=="locked")selectedId=menu.next;
    ClearActors();
    effects.ResetFlight();
    sound.Pause(true);
    rules.Change();
    page=Page.Briefing;
    route=0;
    side=false;
    SetWorld();
    SetHero();
    Preview();
  }
  void Hangar() {
    fleet.InHangar=true;
    if(page==Page.Result){ClearActors();effects.ResetFlight();hero.SetActive(true);}
    fromMap=page==Page.Map;
    foreach(var wing in formation)wing.SetActive(false);
    StopTrack();
    world.gameObject.SetActive(false);
    if(!bay) {
      bay=new GameObject("Flight deck");
      bay.AddComponent<FlightBay>();
    }
    bay.SetActive(true);
    sun.transform.rotation=Quaternion.Euler(47,205,0);
    sun.intensity=1.45f;
    sun.color=new Color(1,.91f,.78f);
    page=Page.Hangar;
    ResetWorkshop();
    Preview();
  }
  void Preview() {
    float t=Time.unscaledTime;
    if(page==Page.Hangar) {
      WorkshopPreview();
      return;
    }
    cam.orthographic=false;
    cam.fieldOfView=29;
    cam.transform.SetPositionAndRotation(new Vector3(0,1130,-580),Quaternion.Euler(62,0,0));
    float swell=Mathf.Sin(t*.42f);
    hero.transform.position=cam.transform.position+cam.transform.forward*920+cam.transform.right*126+cam.transform.up*(12*swell);
    hero.transform.rotation=Quaternion.Euler(-9,44+5*swell,13+6*Mathf.Cos(t*.43f));
    hero.transform.localScale=Vector3.one*4.06f;
    fleet.Animate(hero,t,0,0,false,0,0);
    for(int i=0;i<2;i++){
      var wing=formation[i];wing.SetActive(true);
      float rise=(i==0?170:-183)+14*Mathf.Sin(t*.49f+i);
      wing.transform.position=cam.transform.position+cam.transform.forward*1080+cam.transform.right*(i==0?-39:212)+cam.transform.up*rise;
      wing.transform.rotation=Quaternion.Euler(-7,43+3*swell,7);
      wing.transform.localScale=Vector3.one*(i==0?.85f:1.1f);
      fleet.Animate(wing,t,0,0,false,0,0);
    }
    float distance=132+76*Mathf.Sin(t*.18f);
    if(openingTime>=0)OpeningPose(ref distance);
    world.Draw(distance,t);
  }
  // Pull back from the briefing lens before the first combat tick.
  void DepartureView(){
    float t=Time.unscaledTime,k=Mathf.SmoothStep(0,1,departure);
    var start=new Vector3(0,1130,-580);
    var rotation=Quaternion.Euler(62,0,0);
    var forward=rotation*Vector3.forward;
    var up=rotation*Vector3.up;
    var centre=(start+forward*1300)*k;
    float distance=1300/Mathf.Max(.025f,k);
    cam.orthographic=false;
    cam.transform.rotation=Quaternion.Euler(60+2*k,0,0);
    cam.transform.position=centre-cam.transform.forward*distance;
    cam.nearClipPlane=distance-1100;
    cam.farClipPlane=distance+1850;
    cam.fieldOfView=2*Mathf.Rad2Deg*Mathf.Atan(Mathf.Lerp(400,1300*Mathf.Tan(14.5f*Mathf.Deg2Rad),k)/distance);
    float swell=Mathf.Sin(t*.42f);
    var lead=start+forward*920+Vector3.right*126+up*(12*swell);
    var p=frame.player;
    hero.transform.position=Vector3.Lerp(FlightSpace.At(p.x,p.y,155),lead,k);
    hero.transform.rotation=Quaternion.Euler(-9*k,(44+5*swell)*k,(13+6*Mathf.Cos(t*.43f))*k-20*Mathf.Sin(k*Mathf.PI));
    hero.transform.localScale=Vector3.one*Mathf.Lerp(1,4.06f,k);
    fleet.Animate(hero,t,0,0,false,0,0);
    for(int i=0;i<2;i++){
      var wing=formation[i];
      wing.SetActive(true);
      float x=(i==0?-39:212)+(i==0?-1:1)*(1-k)*940;
      float y=(i==0?170:-183)+14*Mathf.Sin(t*.49f+i)+(1-k)*460;
      wing.transform.position=start+forward*1080+Vector3.right*x+up*y;
      wing.transform.rotation=Quaternion.Euler(-7,43+3*swell,7);
      wing.transform.localScale=Vector3.one*(i==0?.85f:1.1f);
      fleet.Animate(wing,t,0,0,false,0,0);
    }
    world.Draw((132+76*Mathf.Sin(t*.18f))*k,t);
    sound.Draw(.94f*(1-departure),false,0);
  }
  void FlightView(){
    departure=0;
    foreach(var wing in formation)wing.SetActive(false);
    hero.transform.localScale=Vector3.one;
    cam.nearClipPlane=1;
    cam.farClipPlane=3600;
    cam.orthographic=true;
    cam.orthographicSize=400;
    cam.transform.SetPositionAndRotation(new Vector3(0,1558.846f,-900),Quaternion.Euler(60,0,0));
    DrawModels();
  }
  void Launch(int id,int kind=0) {
    if(kind==2) id=1;
    if(kind==3){
      int day=menu.day;
      rules.Change();
      if(day!=menu.day||id!=menu.daily){OpenMap();Pick(menu.daily);return;}
    }
    if(kind!=2&&kind!=3&&menu.jobs[id-1].access=="locked") return;
    StopTrack();
    selectedId=id;
    departure=kind!=5&&!automated&&(page==Page.Briefing||page==Page.Map||page==Page.Hangar)?1:0;
    route=kind;
    side=kind==1;
    ClearActors();
    effects.ResetFlight();
    SetWorld();
    if(hero==null) SetHero();
    // Do the one-time sRGB conversion before the first interactive frame.
    ThemeTexture("bomb");
    ThemeTexture("pause");
    ThemeTexture("sound");
    ThemeTexture("muted");
    ThemeTexture("full");
    // Load common airframes and this route's boss before the flight clock starts.
    bool finalFormation=id==22&&kind!=5;
    PrimeModel("fighter",finalFormation?9:6);
    PrimeModel("bomber",2);
    PrimeModel("courier",1);
    PrimeModel("director",1);
    if((kind==0||kind==3||kind==4) && menu.index!=0){
      PrimeModel("infantry",2);
      PrimeModel("vacantMG",1);
    }
    if(id>=21)PrimeModel("longGun",1);
    if(id==2||id==14)PrimeModel("ambush",1);
    if(id==9||id==15)PrimeModel("lamp",1);
    if(id==1||id==4||id==7||id==9||id==13||id==14||id==16||id==19)PrimeModel("fieldMG",1);
    if(!selected.naval&&id>=12)PrimeModel("roofRocket",2);
    PrimeModel("rotor",1);
    if(!selected.naval){
      PrimeModel("twinMG",1);
      PrimeModel("burner",1);
      PrimeModel("siege",1);
      PrimeModel("depot",1);
      PrimeModel("launcher",1);
    }else PrimeModel("submarine",1);
    PrimeModel("leader",1);
    PrimeModel("raider",finalFormation?3:2);
    PrimeModel("tank",2);
    PrimeModel("fort",2);
    if(selected.naval){
      PrimeModel("boat",2);
      PrimeModel("cutter",1);
    }
    if(!string.IsNullOrEmpty(selected.bossModel))PrimeModel(selected.bossModel,1);
    rules.Start(id,kind);
    if(frame.support.weapon=="wing")PrimeModel("wingman",2);
    if(frame.assault){
      if(id==3||id==8||id==19||id==22)PrimeModel("diver",2);
      if(id==15||id==18||id==21||id==22)PrimeModel("rangefinder",1);
      if(id==8||id==19){
        PrimeModel("minelayer",1);
        PrimeModel("buoy",3);
      }
      if(id==6||id==15){
        PrimeModel("railEngine",1);
        PrimeModel("railGun",2);
        if(!railBed)railBed=fleet.Create("railBed");
        railBed.SetActive(true);
      }
    }
    WarmFlightText();
    if((kind==0||kind==4)&&!frame.practice)Save();
    StartRecorder();
    ClearRadio();
    sound.Select(id);
    sound.Pause(false);
    elapsed=settling=pitch=shake=0;
    previousY=frame.player.y;
    hero.SetActive(true);
    Resume();
    if(departure>0)DepartureView();else FlightView();
  }
  void Resume() {
    cursor=Input.mousePosition;
    mouse=false;
    page=Page.Playing;
    PauseRadio(false);
    sound.Pause(false);
  }
  void Pause(){
    if(page!=Page.Playing||frame.status!="playing")return;
    if(departure>0)FlightView();
    if(route==2){rules.Change(8,0);Save();}
    rules.ReadPauseReport();
    page=Page.Pause;
    PauseRadio(true);
    sound.Pause(true);
  }
  void OnApplicationFocus(bool focused){
    if(check)return;
    if(!focused&&openingTime>=0)EndOpening();
    if(!focused)Pause();
    QualitySettings.vSyncCount=focused?1:0;
    Application.targetFrameRate=focused?60:10;
  }
  void Update() {
    openingSkipped=false;
    if(rules==null||!hero)return;
    if(Screen.width!=Mathf.RoundToInt(viewport.x*2+viewport.width)||Screen.height!=Mathf.RoundToInt(viewport.y*2+viewport.height))Viewport();
    if(openingTime>=0){
      if(!automated)AdvanceOpening(Time.unscaledDeltaTime,Input.anyKeyDown);
      return;
    }
    if(!playingTrack&&(page==Page.Briefing||page==Page.Map||page==Page.Hangar))
      sound.Menu(page==Page.Map?1:page==Page.Hangar?2:0);
    if(reviewOpen){if(Input.GetKeyDown(KeyCode.Escape))CloseReview();return;}
    if(chooseMode&&Input.GetKeyDown(KeyCode.Escape)){chooseMode=false;return;}
    if(profilesOpen){
      if(Input.GetKeyDown(KeyCode.Escape))CloseProfiles();
      return;
    }
    if(page==Page.Briefing)PollRelease();
    if(settingsOpen){
      if(Input.GetKeyDown(KeyCode.Escape)&&updateState!=UpdateState.Installing)CloseSettings();
      return;
    }
    if(automated){
      if(checkStep>=0)CheckFlightUpdate();
      return;
    }
    if(chooseMode)return;
    if(Input.GetKeyDown(KeyCode.M)) ToggleMusic();
    if(Input.GetKeyDown(KeyCode.Escape)||Input.GetKeyDown(KeyCode.P)) {
      if(page==Page.Pause) Resume();
      else if(page==Page.Playing) Pause();
      else if(page==Page.Hangar)LeaveBay();
      else if(page==Page.Map)Brief();
      return;
    }
    if(page==Page.Map){UpdateTrack();return;}
    if(page==Page.Hangar||page==Page.Briefing) {
      if(page==Page.Hangar&&(Input.GetKeyDown(KeyCode.LeftArrow)||Input.GetKeyDown(KeyCode.RightArrow))){
        ResetView();
        Change(2,(menu.active+menu.count+(Input.GetKeyDown(KeyCode.RightArrow)?1:-1))%menu.count);
      }
      Preview();
      if(Input.GetKeyDown(KeyCode.Return)&&page==Page.Briefing) Launch(selectedId);
      return;
    }
    if(page!=Page.Playing)return;
    float dt=Mathf.Min(.12f,Time.unscaledDeltaTime);
    if(departure>0){
      departure=Mathf.Max(0,departure-dt/.94f);
      if(departure>0)DepartureView();else FlightView();
      return;
    }
    if(frame.status!="playing"){
      settling+=dt;
      hurtAge=Mathf.Max(0,hurtAge-dt);
      flashAge=Mathf.Max(0,flashAge-dt);
      Sky(frame,frame.time+settling);
      world.Draw(frame.distance,frame.time+settling);
      DrawBossDefeat(settling);
      effects.Draw(frame,dt);
      if(settling>(frame.status=="won"?1.7f:1.05f)) {
        ClearRadio();
        page=Page.Result;
        sound.Pause(true);
      }
      return;
    }
    int x=(Input.GetKey(KeyCode.RightArrow)?1:0)-(Input.GetKey(KeyCode.LeftArrow)?1:0);
    int y=(Input.GetKey(KeyCode.DownArrow)?1:0)-(Input.GetKey(KeyCode.UpArrow)?1:0);
    Vector3 pos=Input.mousePosition;
    if(pos!=cursor)mouse=true;
    if(x!=0||y!=0||!viewport.Contains(pos))mouse=false;
    cursor=pos;
    float aimX=mouse?((pos.x-viewport.x)/viewport.width-.5f)*FlightSpace.Width:frame.player.x;
    float aimY=mouse?(1-(pos.y-viewport.y)/viewport.height)*800:frame.player.y;
    var point=(new Vector2(pos.x-viewport.x,Screen.height-pos.y-viewport.y))*(1600/viewport.width);
    bool onTools=new Rect(1376,36,51,51).Contains(point)||new Rect(1438,36,51,51).Contains(point)||new Rect(1501,36,51,51).Contains(point);
    if(onTools||new Rect(leftBomb?48:1445,800,99,64).Contains(point)){
      aimX=frame.player.x;aimY=frame.player.y;mouse=false;
    }
    bool bomb=Input.GetKeyDown(KeyCode.Space)||(Input.GetMouseButtonDown(0)&&viewport.Contains(pos)&&!onTools);
    Advance(dt,aimX,aimY,bomb,x,y,mouse);
  }
  void Advance(float dt,float x,float y,bool bomb,int horizontal,int vertical,bool pointed) {
    bool wasBoss=frame.boss;
    rules.Tick(dt,x,y,bomb,horizontal,vertical,pointed);
    if(checkStep>=0)checkTickedAt=System.Diagnostics.Stopwatch.GetTimestamp();
    Present(frame.advance,wasBoss);
  }
  void Present(float dt,bool wasBoss) {
    elapsed+=dt;
    var f=frame;
    sound.Phase(f.stage);
    sound.Sector(f.sector);
    sound.Draw(f.time,f.boss,f.player.bank);
    sound.Flight(f,side ? selected.sideRoute : selected.route,route!=2);
    if(!wasBoss&&f.boss)sound.Play("boss",0,0);
    hurtAge=Mathf.Max(0,hurtAge-dt);
    flashAge=Mathf.Max(0,flashAge-dt);
    shake=Mathf.Max(0,shake-dt*23);
    foreach(var e in f.events) {
      if(e.type=="explode" && e.kind=="infantry"){
        if(active.TryGetValue(e.source,out var man)){
          active.Remove(e.source);
          fallen.Add(new Fallen{man=man,impact=e,start=f.time,distance=f.distance});
        }
        sound.Play("hit",e.size,e.x);
        continue;
      }
      if(e.type=="blast"||e.type=="crash"||e.type=="explode"&&e.kind=="boss")shake=Mathf.Max(shake,Mathf.Min(8,e.size/13));
      if(e.type=="hurt"){shake=Mathf.Max(4,shake);hurtAge=.31f;}
      if(e.type=="chain" && e.kind=="mount")shake=Mathf.Max(3,shake);
      if(e.type=="blast"||e.kind=="boss"&&e.type=="explode")flashAge=.10f;
      world.Excavate(e,f.distance);
      string cue=e.type=="salvo"?(e.pattern=="lock"||e.pattern=="sweep"||e.pattern=="missile"||e.pattern=="burst"?e.pattern:e.weapon??e.type):e.type;
      if(e.type=="crash")cue=e.ground?"explode":"splash";
      if(e.type=="roof")cue="chain";
      sound.Play(cue=="airburst"?"flak":cue,e.size,e.x);
      if((e.type=="blast"&&!e.ground)||((e.type=="explode"||e.type=="chain")&&
          (e.kind=="boat"||e.bossType=="ship"||e.bossType=="carrier")))
        sound.Play("splash",e.size,e.x);
      if(e.type=="blast"||e.type=="crash"||e.type=="strafe"||e.type=="roof"||(e.ground&&e.type=="explode"))
        world.Blast(e.x,e.y,f.distance,e.size,e.type,e.car??e.wreck??e.kind);
      if(!string.IsNullOrEmpty(e.car))Derail(e);
    }
    float kick=shake*shakeGain*(hurtAge>0?.86f:.42f);
    cam.transform.position=new Vector3(Mathf.Sin(f.time*46)*kick,1558.846f,-900);
    RecordFlight(f);
    RadioTraffic(f,wasBoss);
    float target=Mathf.Clamp((f.player.y-previousY)/Mathf.Max(1,4200*dt),-.16f,.16f);
    pitch+=(target-pitch)*(1-Mathf.Exp(-15*dt));
    previousY=f.player.y;
    DrawModels();
    effects.Draw(f,dt);
    if(f.status!="playing"){
      rules.Change();
      Save();
    }
  }
  Actor lastBoss;
  struct Fallen {
    public GameObject man;
    public Cue impact;
    public float start,distance;
  }
  readonly List<Fallen> fallen=new List<Fallen>(4);
  void DrawFallen(){
    for(int i=fallen.Count-1;i>=0;i--){
      var body=fallen[i];
      var e=body.impact;
      float y=e.y+frame.distance-body.distance;
      if(y>850){
        Recycle(body.man);
        fallen.RemoveAt(i);
        continue;
      }
      float t=Mathf.Clamp01((frame.time-body.start)/.36f);
      float side=(e.source&1)==0?-1:1;
      float roll=side*Mathf.SmoothStep(0,89,t);
      float lift=4.8f*Mathf.Abs(Mathf.Sin(roll*Mathf.Deg2Rad));
      body.man.transform.SetPositionAndRotation(FlightSpace.At(e.x,y-.5f*lift,25+lift),
        Quaternion.Euler(0,-e.heading*Mathf.Rad2Deg+side*18*t,roll));
      if(t>=.75f && !charred.Contains(body.man))BurnHull(body.man,.29f);
    }
  }
  readonly HashSet<GameObject> charred=new HashSet<GameObject>();
  MaterialPropertyBlock scorch;
  static readonly int charId=Shader.PropertyToID("_Char");
  void BurnHull(GameObject obj,float amount){
    if(scorch==null)scorch=new MaterialPropertyBlock();
    charred.Add(obj);
    scorch.SetFloat(charId,amount);
    foreach(var surface in obj.GetComponent<FlightPose>().surfaces)surface.SetPropertyBlock(scorch);
  }
  void Derail(Cue e){
    if(!railBed||!active.TryGetValue(e.source,out var car))return;
    active.Remove(e.source);
    car.transform.SetParent(railBed.transform,false);
    car.transform.localPosition=new Vector3(e.x,1.4f,0);
    bool engine=e.car=="railEngine";
    car.transform.localScale=new Vector3(1,engine?.64f:.78f,1);
    car.transform.localRotation=Quaternion.Euler(5,engine&&selectedId==15?177:-3,3);
    var pose=car.GetComponent<FlightPose>();
    if(pose.turret)pose.turret.localRotation=Quaternion.Euler(-8,12,13);
    if(pose.cradle)pose.cradle.localRotation=Quaternion.identity;
    BurnHull(car,.92f);
    brokenCars.Add(car);
  }

  // A rear car coasts for 0.65 s after a coupling breaks. Keep a wreck
  // ahead of its buffers without moving a surviving actor or its hitbox.
  void CoastWrecks(Actor[] units){
    float dir=selectedId==6?1:-1;
    for(int pass=0;pass<brokenCars.Count;pass++){
      bool moved=false;
      foreach(var wreck in brokenCars){
        var p=wreck.transform.localPosition;
        float front=p.x*dir;
        float limit=front;
        foreach(var car in units){
          if(car.model=="railGun"&&car.x*dir<front)limit=Mathf.Max(limit,car.x*dir+82);
        }
        foreach(var other in brokenCars){
          float x=other.transform.localPosition.x*dir;
          if(x<front)limit=Mathf.Max(limit,x+82);
        }
        if(limit<=front)continue;
        p.x=limit*dir;
        wreck.transform.localPosition=p;
        moved=true;
      }
      if(!moved)break;
    }
  }

  // Keep the final pose independent of simulation time, which stops on victory.
  void DrawBossDefeat(float t){
    if(frame.status!="won"||lastBoss.kind!="boss"||!active.TryGetValue(lastBoss.id,out var obj))return;
    var a=lastBoss;
    bool flying=a.altitude>100,ship=a.model=="ship"||a.model=="carrier",mech=a.model=="mech";
    if(flying&&t>=.86f){obj.SetActive(false);return;}
    float progress=Mathf.Min(1,t*t);
    float fall=flying?156*t*t:ship?31*t*t:mech?72*progress:24*Mathf.Min(1,t);
    float x=a.x+(flying?28*t:0),y=a.y+.5f*fall+(flying?62*t:0);
    float yaw=a.angle+(flying?.31f*t:0);
    float roll=flying?-1.08f*t:ship?-.11f*t:mech?-.42f*progress:0;
    float dive=flying?.62f*t:mech?.35f*Mathf.Min(1,t):0;
    obj.transform.SetPositionAndRotation(FlightSpace.At(x,y,a.altitude-fall),
      Quaternion.Euler(dive*Mathf.Rad2Deg,-yaw*Mathf.Rad2Deg,roll*Mathf.Rad2Deg));
    fleet.Animate(obj,frame.time+t,0,a.deploy,a.fired,a.dive,a.phase);
    if(!flying)BurnHull(obj,Mathf.Clamp01(t*1.4f/.9f));
  }
  void DrawModels(){
    var f=frame;
    world.Draw(f.distance,f.time);
    Sky(f,f.time);
    var p=f.player;
    hero.transform.SetPositionAndRotation(FlightSpace.At(p.x,p.y,155),Quaternion.Euler(pitch*Mathf.Rad2Deg,p.renderBank*26.36f,-p.renderBank*Mathf.Rad2Deg));
    if(f.status=="lost")hero.SetActive(false);
    effects.WingTips(hero.transform,menu.active);
    fleet.Animate(hero,f.time,p.invuln>0&&Mathf.Sin(f.time*23)>0?.055f:0,0,false,0,0);
    if(railBed&&railBed.activeSelf){
      float crossing=selectedId==6?2324:3640;
      railBed.transform.position=FlightSpace.At(0,400+f.distance-crossing,25);
      if(brokenCars.Count!=0)CoastWrecks(f.units);
    }
    seen.Clear();
    if(fallen.Count!=0)DrawFallen();
    foreach(var a in f.units){
      if(a.kind=="boss")lastBoss=a;
      seen.Add(a.id);
      if(!active.TryGetValue(a.id,out var obj)){
        string key=a.model=="fieldMG" && a.phase==1?"vacantMG":a.model;
        obj=pool.TryGetValue(key,out var q)&&q.Count>0?q.Pop():fleet.Create(key);
        obj.SetActive(true);
        active.Add(a.id,obj);
        var initial=obj.GetComponent<FlightPose>();
        initial.roll=initial.pitch=0;
        initial.yaw=a.angle;
      }
      float d=Mathf.Clamp01(a.fall/.76f),spin=a.spin*d*(.5f+.5f*d);
      float h=Mathf.Lerp(a.altitude,a.grounded?24:2,d*d);
      var pose=obj.GetComponent<FlightPose>();
      float roll=a.kind=="boss"&&h>100?-1.3f*a.angle:a.bank;
      float tilt=0,steering=0;
      if(a.model=="diver"){
        float plunge=a.plunge;
        tilt=(plunge<pose.pitch?-.37f:.43f)*Mathf.Sin(plunge*Mathf.PI)*(1-d);
        pose.pitch=plunge;
      }
      if(a.kind=="fighter"&&a.model!="rotor"){
        if(d<=0&&f.advance>0){
          steering=(float)System.Math.Tanh((a.angle-pose.yaw)*.86/f.advance);
          float target=-.26f*a.angle-.29f*steering;
          float dive=.21f*Mathf.Sin(Mathf.PI*Mathf.Clamp01((a.sortieAge-1.2f)/2.4f));
          float response=1-Mathf.Exp(-10*f.advance);
          pose.roll+=(target-pose.roll)*response;
          pose.pitch+=(dive+.11f*Mathf.Abs(pose.roll)-pose.pitch)*response;
          pose.yaw=a.angle;
        }
        roll=pose.roll;
        tilt=(1-d)*pose.pitch;
      }
      roll=roll*(1-d)+3.67f*spin;
      obj.transform.SetPositionAndRotation(FlightSpace.At(a.x,a.y,h),Quaternion.Euler((tilt+.98f*d)*Mathf.Rad2Deg,-(a.angle+spin*.62f)*Mathf.Rad2Deg,roll*Mathf.Rad2Deg));
      if(a.model=="railEngine"&&selectedId==15)obj.transform.rotation=Quaternion.Euler(0,180,0);
      obj.transform.localScale=Vector3.one*(a.kind=="escort"?.68f:1);
      if((a.model=="leader"||a.model=="raider")&&steering!=0)
        effects.EnemyWingTips(obj.transform,a,steering,f.time);
      fleet.SetMounts(obj,a.left,a.right);
      if(a.kind=="boss")pose.AlignBatteries(a.span,a.angle);
      bool vessel=a.kind=="boat"||a.model=="ship"||a.model=="carrier";
      float tone=a.kind=="escort"?-1:vessel?(selected.theme=="estuary"?2.25f:1.29f):0;
      fleet.Animate(obj,f.time,d>0?0:a.flash,a.deploy,a.fired,a.dive,a.phase,tone,a,f.events);
      float heading=(a.angle-a.aimAngle)*Mathf.Rad2Deg;
      if(pose.turret)pose.turret.localRotation=Quaternion.AngleAxis(heading,Vector3.up);
      if(pose.rack)pose.rack.localRotation=Quaternion.AngleAxis(Mathf.DeltaAngle(0,heading)*a.deploy,Vector3.up)*pose.rack.localRotation;
      if(d>0&&!charred.Contains(obj))BurnHull(obj,.74f/.9f);
    }
    if(railBed&&railBed.activeSelf)fleet.SeparateGuns(f,active);
    if(f.status=="won"&&lastBoss.kind=="boss"){
      foreach(var e in f.events)if(e.type=="win"){lastBoss.x=e.x;lastBoss.y=e.y;}
      seen.Add(lastBoss.id);
      DrawBossDefeat(0);
    }
    removed.Clear();
    foreach(var item in active)if(!seen.Contains(item.Key))removed.Add(item.Key);
    foreach(int id in removed){Recycle(active[id]);active.Remove(id);}
  }
  void Recycle(GameObject obj) {
    var pose=obj.GetComponent<FlightPose>();
    if(charred.Remove(obj)||pose.hit||pose.tone!=0){
      foreach(var surface in pose.surfaces)surface.SetPropertyBlock(null);
      pose.hit=false;pose.tone=0;
    }
    obj.SetActive(false);
    if(!pool.TryGetValue(obj.name,out var stack))pool[obj.name]=stack=new Stack<GameObject>();
    stack.Push(obj);
  }
  void PrimeModel(string kind,int count) {
    int left=count-(pool.TryGetValue(kind,out var stock)?stock.Count:0);
    while(left-->0)Recycle(fleet.Create(kind));
  }
  void ClearActors() {
    foreach(var body in fallen)Recycle(body.man);
    fallen.Clear();
    foreach(var car in brokenCars){
      car.transform.SetParent(null,false);
      Recycle(car);
    }
    brokenCars.Clear();
    if(railBed)railBed.SetActive(false);
    weatherLayer.enabled=false;
    hurtAge=flashAge=0;
    foreach(var obj in active.Values)Recycle(obj);
    active.Clear();
    lastBoss=default;
  }
}
