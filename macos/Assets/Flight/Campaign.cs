using UnityEngine;

public sealed partial class Sortie {
  bool fromMap,playingTrack;
  float trackStart;
  Texture2D mapTint,briefTint,chartTint,marker,launchArt;
  readonly Texture2D[] photos=new Texture2D[22];
  static Color Rgb(int hex,float a=1) => new Color(((hex>>16)&255)/255f,((hex>>8)&255)/255f,(hex&255)/255f,a).linear;
  static Texture2D Layer(int w,int h,System.Func<float,float,Color> shade) {
    var t=new Texture2D(w,h,TextureFormat.RGBA32,false);
    t.wrapMode=TextureWrapMode.Clamp;
    for(int y=0;y<h;y++)for(int x=0;x<w;x++)t.SetPixel(x,h-1-y,shade(x/(w-1f),y/(h-1f)));
    t.Apply(false,true);
    return t;
  }
  void ChartArt(){
    if(mapTint)return;
    mapTint=Layer(180,100,(x,y)=>Rgb(0x0b1c27,.997f-.12f*x*x*(1-.82f*y)));
    briefTint=Layer(160,120,(x,y)=>{
      float image=Mathf.Lerp(.12f,.83f,x)*(1-Mathf.SmoothStep(.18f,.995f,(y+.18f*x)/.78f));
      return Rgb(0x091b2b,1-image);
    });
    chartTint=Layer(120,120,(x,y)=>Rgb(0x061c2e,.40f+.53f*Mathf.Clamp01(2.6f*((x-.5f)*(x-.5f)+(y-.5f)*(y-.5f)))));
    marker=Layer(150,150,(x,y)=>Rgb(0xffffff,Mathf.Clamp01((.25f-(x-.5f)*(x-.5f)-(y-.5f)*(y-.5f))*100)));
    launchArt=Layer(360,112,(x,y)=>x<(1-y)*.056f||x>1-.056f*y?Color.clear:y>.93f?Rgb(0x9b571b):Color.Lerp(Rgb(0xffd470),Rgb(0xffa516),y));
  }
  Texture2D Photo(int id) {
    if(!photos[id-1])photos[id-1]=Resources.Load<Texture2D>("Routes/"+id);
    return photos[id-1];
  }
  void Cover(Rect rect,int id,float anchor,Color tint) {
    var t=Photo(id);
    if(!t)return;
    float ratio=(rect.width/rect.height)/((float)t.width/t.height);
    float w=Mathf.Min(1,ratio),h=Mathf.Min(1,1/ratio);
    GUI.color=tint;
    GUI.DrawTextureWithTexCoords(rect,t,new Rect((1-w)*anchor,1-h,w,h));
    GUI.color=Color.white;
  }
  void OpenMap(){
    ChartArt();
    ClearRadio();
    if(page==Page.Result||page==Page.Pause){
      ClearActors();effects.ResetFlight();hero.SetActive(true);Preview();
    }
    page=Page.Map;
    Pick(selectedId);
  }
  void LeaveBay(){
    if(menu.active!=menu.equipped)Change(2,menu.equipped);
    if(!fromMap){Brief();return;}
    bay.SetActive(false);
    SetWorld();
    Preview();
    OpenMap();
  }
  void StopTrack(){
    if(playingTrack)sound.Pause(true);
    playingTrack=false;
  }
  void StartTrack(){
    playingTrack=true;
    trackStart=Time.unscaledTime;
    sound.Select(selectedId,true);
  }
  float nextDayCheck;
  void UpdateTrack(){
    if(Time.unscaledTime>=nextDayCheck){
      nextDayCheck=Time.unscaledTime+1;
      if((System.DateTime.Today-new System.DateTime(1970,1,1)).Days!=menu.day)rules.Change();
    }
    if(playingTrack)sound.Draw(Time.unscaledTime-trackStart,false,0);
  }
  void Pick(int id){
    if(selectedId!=id)assaultSelected=false;
    selectedId=id;
    if(playingTrack)StartTrack();
  }
  void Dot(float x,float y,float radius,Color color){
    GUI.color=color;
    GUI.DrawTexture(new Rect(x-radius,y-radius,radius*2,radius*2),marker);
    GUI.color=Color.white;
  }
  static bool Tap(Rect r)=>GUI.Button(r,GUIContent.none,GUIStyle.none);
  bool Tab(float x,float y,float w,float h,string s,int size,Color fg,Color bg,bool enabled=true){
    Rect r=new Rect(x,y,w,h);
    if(bg.a>0)Box(x,y,w,h,bg);
    if(enabled&&r.Contains(Event.current.mousePosition))Box(x,y,w,h,Rgb(0xffffff,.12f));
    Text(x,y,w,h,s,size,fg,true,TextAnchor.MiddleCenter);
    return enabled&&Tap(r);
  }
  void EdgeBox(float x,float y,float w,float h,Color c){
    Box(x,y,w,1,c);Box(x,y+h-1,w,1,c);Box(x,y,1,h,c);Box(x+w-1,y,1,h,c);
  }
  void MapGui(){
    ChartArt();
    GUI.DrawTexture(new Rect(0,0,1600,900),mapTint);
    if(IconButton("closeMap",112,39)){Brief();return;}
    Text(191,33,184,61,"战役航线",35,Rgb(0xfff1d5),true);
    for(int i=0;i<2;i++){
      bool on=side==(i==1);
      if(Tab(377+94*i,37,94,55,i==0?"主线":"支线",22,on?ink:cloud,on?Rgb(0xf5bd5f):ink)){side=i==1;Pick(selectedId);}
    }
    EdgeBox(377,37,188,55,Rgb(0xafc8d7,.38f));
    int cleared=0,stars=0,extra=0;
    foreach(var job in menu.jobs){if(job.stars>0)cleared++;stars+=job.stars;if(job.cleared)extra++;}
    if(cleared<22){
      if(Tab(589,38,97,50,"前往 "+menu.next.ToString("00")+" ›",20,gold,Color.clear)){side=false;Pick(menu.next);}
      Box(594,88,84,1,gold);
    }
    float dx=cleared<22?706:594;
    if(Tab(dx,39,164,51,"每日 "+menu.daily.ToString("00")+(menu.claimed?" ✓":" +100"),20,sea,Rgb(0x123b4c,.79f))){side=false;Pick(menu.daily);}
    EdgeBox(dx,39,164,51,Rgb(0x8bd6de,.48f));
    Text(885,37,603,55,difficulty[menu.index]+"    "+(side?extra+" / 22 支线已达成":cleared+" / 22 已通关    ★ "+stars+" / 66"),22,Rgb(0xf5d499),true,TextAnchor.MiddleRight);
    Box(112,130,1376,1,Rgb(0xc1d1d1,.26f));Box(112,200,1376,1,Rgb(0xc1d1d1,.26f));
    for(int i=0;i<menu.chapters.Length;i++){
      float x=112+1376f*i/6;
      bool on=i==menu.jobs[selectedId-1].chapter;
      if(Tab(x,131,229,69,menu.chapters[i],22,on?gold:cloud,on?Rgb(0xc57f20,.1f):Color.clear)){
        var job=System.Array.Find(menu.jobs,m=>m.chapter==i&&m.stars==0)??System.Array.Find(menu.jobs,m=>m.chapter==i);
        Pick(job.id);
      }
      if(on)Box(x,197,229,4,gold);
    }
    DrawChart(menu.jobs[selectedId-1].chapter);
    MissionBrief(menu.jobs[selectedId-1]);
  }
  void DrawChart(int chapter){
    int first=System.Array.FindIndex(menu.jobs,m=>m.chapter==chapter);
    int count=System.Array.FindLastIndex(menu.jobs,m=>m.chapter==chapter)-first+1;
    var r=new Rect(112,238,537,599);
    Box(r.x,r.y,r.width,r.height,Rgb(0x103140));
    Cover(r,first+count/2+1,0,new Color(.37f,.6f,.69f,.56f));
    GUI.DrawTexture(r,chartTint);
    for(int i=0;i<8;i++){
      Box(r.x+i*r.width/8,r.y,1,r.height,Rgb(0xbfe7ff,.09f));
      Box(r.x,r.y+i*r.height/8,r.width,1,Rgb(0xbfe7ff,.09f));
    }
    Vector2 Node(int i)=>new Vector2(r.x+r.width*((i+chapter)%2==1?.69f-.02f*i:.3f+.02f*i),r.yMax-r.height*(i+.5f)/count);
    for(int i=1;i<count;i++){
      var a=Node(i-1);var d=Node(i)-a;
      var matrix=GUI.matrix;
      GUI.matrix=matrix*Matrix4x4.TRS(a,Quaternion.Euler(0,0,Mathf.Atan2(d.y,d.x)*Mathf.Rad2Deg),Vector3.one);
      bool secured=menu.jobs[first+i-1].stars>0;
      for(float k=0;k<d.magnitude;k+=15)Box(k,-1.5f,secured?14:7,3,secured?sea:Rgb(0xfee7ac,.65f));
      if(menu.jobs[first+i].id==selectedId)Dot(d.magnitude*(.25f+Mathf.Repeat(Time.unscaledTime*.28f,.5f)),0,5,gold);
      GUI.matrix=matrix;
    }
    for(int i=0;i<count;i++){
      var m=menu.jobs[first+i];var p=Node(i);
      bool flip=(i+chapter)%2==1,on=m.id==selectedId;
      float x=p.x+(flip?92:-92),y=p.y,w=28+21*m.title.Length;
      float bx=x+(flip?-40-w:40);
      var hit=new Rect(Mathf.Min(x-37,bx),y-39,Mathf.Max(x+37,bx+w)-Mathf.Min(x-37,bx),78);
      if(on)Dot(x,y,39+5*Mathf.Sin(Time.unscaledTime*2),Rgb(0xffb133,.22f));
      Dot(x,y,on?36:32,on?Rgb(0x956324):ink);
      Dot(x,y,29,on?Rgb(0xffefb5):cloud);
      Dot(x,y,27,on?gold:Rgb(0x0a2233));
      Text(x-29,y-29,58,58,m.id.ToString("00"),26,on?ink:cloud,true,TextAnchor.MiddleCenter);
      Box(bx,y-37,w,74,hit.Contains(Event.current.mousePosition)?Rgb(0x2f4555):on?Rgb(0x332416,.95f):Rgb(0x041824,.89f));
      if(on)EdgeBox(bx,y-37,w,74,Rgb(0xf7c05b,.72f));
      Text(bx,y-32,w,34,m.title,21,Color.white,true,TextAnchor.MiddleCenter);
      string badge=m.access=="locked"?"未解锁":m.access=="practice"?"仅练习":side?(m.cleared?"✓ 已达成":"◇ 支线"):new string('★',m.stars)+new string('☆',3-m.stars);
      Text(bx,y+2,w,31,badge,18,gold,false,TextAnchor.MiddleCenter);
      if(Tap(hit))Pick(m.id);
    }
  }
  void MissionBrief(Mission m){
    var r=new Rect(713,238,775,599);
    Cover(r,m.id,.55f,Color.white);
    GUI.DrawTexture(r,briefTint);
    EdgeBox(r.x,r.y,r.width,r.height,Rgb(0xc7deec,.3f));
    if(!side&&m.stars>0){
      Box(1072,258,386,42,ink);Box(1072,258,3,42,gold);
      Text(1079,258,370,42,"最高 "+m.score.ToString("N0")+" 分　·　最快 "+m.seconds+" 秒",18,gold,false,TextAnchor.MiddleCenter);
    }
    bool today=!side&&menu.daily==m.id,locked=m.access=="locked",practice=m.access=="practice";
    string tag=difficulty[menu.index]+"  /  "+m.id.ToString("00")+(side?"  /  独立支线":today&&!menu.claimed?"  /  今日试飞 +100":"");
    float tx=side?1070:today&&!menu.claimed?1127:881;
    Text(761,387,tx-767,42,tag,19,gold,true);
    string listen=music?(playingTrack?"Ⅱ  停止":"▶  试听")+"   "+m.track:"音乐已关闭 · 按 M 开启";
    if(Tab(tx,388,228,41,listen,18,playingTrack?gold:cloud,Rgb(0x061c2c,.82f),music)){
      if(playingTrack)StopTrack();else StartTrack();
    }
    EdgeBox(tx,388,228,41,playingTrack?gold:Rgb(0x9dbfc3,.4f));
    Text(761,435,674,75,side?m.sideTitle:m.title,50,Rgb(0xfff6e3),true);
    Text(761,510,678,45,side?m.sideRoute:m.route,19,cloud);
    string order=side?"航程 "+m.sideDuration+" 秒　·　"+m.sideOrder:m.intel;
    string prize=m.cleared?"　✓ 已领":"　+60 零件";
    string bonus=side?"◇ "+m.branchHint+(locked||practice?"":prize):m.bonus;
    string note=side?(m.armed?"本次自动卸下支援 · ":"")+"不改变主线进度 · 奖励与主线支线目标共享":"支线　"+m.side+(!m.cleared&&m.armed?"　请先卸下支援":prize);
    if(locked||practice)note="先通关主线 "+(m.id-1).ToString("00")+" 解锁 · "+(locked?"训练档可练习":"练习不计星与奖励");
    Text(761,578,680,40,order,22,Color.white);
    Text(761,620,680,40,bonus,21,Rgb(0xffdb94));
    Text(761,662,680,36,note,note.Length>30?18:20,sea);
    bool attack=!side&&!locked&&!practice&&(menu.index==3||assaultSelected);
    if(!side)OrderStrip(m,locked,practice,attack);
    var action=new Rect(760,729,237,69);
    if(locked)Box(760,729,237,69,Rgb(0x405261));else GUI.DrawTexture(action,launchArt);
    string name=locked?"尚未解锁":practice?"自由练习":side?"支线出击":attack?"强袭出击":"开始出击";
    if(Tab(760,729,237,66,name+"    »",23,locked?cloud:ink,Color.clear,!locked)){Launch(m.id,side?1:attack?4:0);return;}
    if(Tab(1014,735,212,57,menu.plane.name+" · "+menu.mount+"   ›",20,Color.white,Color.clear)){Hangar();return;}
    Box(1030,787,180,1,cloud);
    if(today&&Tab(1234,737,212,53,menu.trial,18,sea,Rgb(0x123f4b,.84f)))Launch(m.id,3);
  }
}
