using UnityEngine;

public sealed partial class Sortie {
  // Keep value snapshots: Rules reuses projectile buffers and the current frame.
  // Only the debrief reads them. No simulation, rewards or input are replayed.
  const int reviewSize=136,reviewStride=1024+64+16;
  const float reviewPeriod=1f/30,reviewWindow=4;
  enum Contact { Friendly,Round,Missile,Ground,Air,Boss,Jet,Ray,Lock,Lane }
  struct Plot {
    public Vector2 position,tail;
    public Contact type;
  }
  struct Sample {
    public float time,heading;
    public string hurt;
    public bool Directional=>hurt!="mine"&&hurt!="impact";
    public int hp,count;
    public Vector2 position;
  }
  readonly Sample[] samples=new Sample[reviewSize];
  readonly Plot[] contacts=new Plot[reviewSize*reviewStride];
  int reviewHead,reviewCount,reviewFocus=-1;
  float reviewNext,reviewTime,reviewClock;
  bool reviewOpen,reviewPlaying,reviewDragging;
  int ReviewIndex(int offset)=>(reviewHead+reviewSize-reviewCount+offset)%reviewSize;
  void StartRecorder(){
    reviewHead=reviewCount=0;
    reviewNext=0;
    CloseReview();
  }
  void RecordFlight(FlightFrame f){
    var s=new Sample{time=f.time-(route==5?selected.duration:0),hp=f.player.hp,position=new Vector2(f.player.x,f.player.y)};
    foreach(var e in f.events){
      if(e.type!="hurt")continue;
      // A missing weapon means collision or zone damage. Zero is a valid shell heading.
      s.hurt=e.pattern=="fuse"||e.pattern=="mine"?e.pattern:string.IsNullOrEmpty(e.weapon)?"impact":e.weapon;
      s.heading=e.heading;
      s.position=new Vector2(e.x,e.y);
      break;
    }
    // Never quantise away an impact or the final moment of the sortie.
    if(s.time<reviewNext&&s.hurt==null&&f.status=="playing")return;
    if(s.time>=reviewNext)reviewNext=Mathf.Max(reviewNext+reviewPeriod,s.time+.5f*reviewPeriod);
    int start=reviewHead*reviewStride;
    foreach(var a in f.units){
      if(s.count>=64)break;
      if(a.fall>0||a.kind=="escort"||a.kind=="wingman")continue;
      var p=new Vector2(a.x,a.y);
      contacts[start+s.count++]=new Plot{position=p,
        type=a.kind=="boss"?Contact.Boss:a.grounded||a.altitude<10?Contact.Ground:Contact.Air};
      if(a.jet.active&&s.count<64)
        contacts[start+s.count++]=new Plot{position=p,type=Contact.Jet,tail=new Vector2(a.jet.dx,a.jet.dy)*a.jet.reach};
    }
    foreach(var w in f.warnings){
      if(s.count>=80)break;
      Contact type;
      switch(w.kind){
        case "ray":type=Contact.Ray;break;
        case "zone":case "fuse":case "lock":type=Contact.Lock;break;
        case "line":case "sweep":type=Contact.Lane;break;
        default:continue;
      }
      contacts[start+s.count++]=new Plot{position=new Vector2(w.x,w.y),tail=new Vector2(w.rx,w.ry),type=type};
    }
    foreach(var b in f.shots){
      if(s.count==reviewStride)break;
      contacts[start+s.count++]=new Plot{position=new Vector2(b.x,b.y),tail=new Vector2(b.vx,b.vy)*-.026f,
        type=!b.enemy?Contact.Friendly:b.pattern=="missile"?Contact.Missile:Contact.Round};
    }
    samples[reviewHead]=s;
    reviewHead=(reviewHead+1)%reviewSize;
    if(reviewCount<reviewSize)reviewCount++;
    while(reviewCount>1&&s.time-samples[ReviewIndex(0)].time>reviewWindow)reviewCount--;
  }
  void OpenReview(){
    if(reviewCount<2)return;
    reviewTime=samples[ReviewIndex(0)].time;
    reviewClock=Time.unscaledTime;
    reviewOpen=reviewPlaying=true;
  }
  void CloseReview(){
    reviewFocus=-1;
    reviewOpen=reviewPlaying=reviewDragging=false;
  }
  static Vector2 ScopePoint(Vector2 p)=>new Vector2(592+p.x*.72f,139+p.y*.72f);
  static readonly Color danger=Rgb(0xff8263);
  void PlotTrack(Plot item){
    var p=ScopePoint(item.position);
    if(item.type==Contact.Ray||item.type==Contact.Jet){
      bool jet=item.type==Contact.Jet;
      for(int j=1;j<=20;j++){
        var q=p+item.tail*(.72f*j/20);
        float r=jet?7+j*.7f:2;
        if(q.x>80+r&&q.x<1104-r&&q.y>139+r&&q.y<715-r)
          Dot(q.x,q.y,r,jet?Rgb(0xffb830,.44f):Rgb(0xffde88,.75f));
      }
      return;
    }
    if(item.type==Contact.Lane||item.type==Contact.Lock){
      var r=item.tail*.72f;
      float x=Mathf.Max(80,p.x-r.x),y=Mathf.Max(139,p.y-r.y);
      float w=Mathf.Min(1104,p.x+r.x)-x,h=Mathf.Min(715,p.y+r.y)-y;
      if(w>0&&h>0){
        Box(x,y,w,h,Rgb(0xff7d35,.15f));
        EdgeBox(x,y,w,h,Rgb(0xffb347,.83f));
      }
      return;
    }
    if(p.x<84||p.x>1100||p.y<143||p.y>711)return;
    switch(item.type){
      case Contact.Ground:
        EdgeBox(p.x-6,p.y-6,12,12,gold);
        Box(p.x-1,p.y-9,2,9,gold);break;
      case Contact.Air:
      case Contact.Boss:
        bool boss=item.type==Contact.Boss;
        float size=boss?24:8;
        Box(p.x-size,p.y-3,size*2,5,danger);
        Box(p.x-2,p.y-size*.55f,4,size*1.15f,danger);
        if(boss)EdgeBox(p.x-29,p.y-18,58,36,Rgb(0xff957c,.63f));
        break;
      case Contact.Friendly:
        Box(p.x-1,p.y-3,2,6,Rgb(0xb8eafa,.60f));break;
      default:
        bool missile=item.type==Contact.Missile;
        var t=p+item.tail*.72f;
        if(t.x>82&&t.x<1102&&t.y>141&&t.y<713)Dot(t.x,t.y,2,Rgb(0xff7461,.54f));
        Dot(p.x,p.y,missile?6:3.6f,missile?gold:danger);
        if(missile)Dot(p.x,p.y,2,ink);
        break;
    }
  }
  void ReviewScope(int index,int hit){
    Box(80,139,1024,576,Rgb(0x092636,.91f));
    var grid=Rgb(0x8dd5d9,.12f);
    for(int i=1;i<16;i++)Box(80+i*64,139,1,576,grid);
    for(int i=1;i<9;i++)Box(80,139+i*64,1024,1,grid);
    EdgeBox(80,139,1024,576,Rgb(0x92dace,.45f));
    int slot=ReviewIndex(index);
    var s=samples[slot];
    for(int j=0;j<s.count;j++)PlotTrack(contacts[slot*reviewStride+j]);
    for(int j=index-1;j>=0;j--){
      var past=samples[ReviewIndex(j)];
      float fade=1-(s.time-past.time)/1.2f;
      if(fade<0)break;
      var prev=ScopePoint(past.position);
      Dot(prev.x,prev.y,1+2*fade,Rgb(0x79f6d0,fade*.8f));
    }
    var p=ScopePoint(s.position);
    Dot(p.x,p.y,13,ink);
    Box(p.x-14,p.y-2,28,4,sea);
    Box(p.x-2,p.y-12,4,23,sea);
    Box(p.x-6,p.y+8,12,3,sea);
    Dot(p.x,p.y,3,Color.white);
    if(hit<0)return;
    var impact=samples[ReviewIndex(hit)];
    if(Mathf.Abs(impact.time-reviewTime)>.32f)return;
    var q=ScopePoint(impact.position);
    EdgeBox(q.x-18,q.y-18,36,36,danger);
    if(!impact.Directional)return;
    var direction=new Vector2(Mathf.Sin(impact.heading),Mathf.Cos(impact.heading));
    for(int i=2;i<12;i++){
      var a=q-direction*(10*i);
      if(a.x>84&&a.x<1100&&a.y>143&&a.y<711)Dot(a.x,a.y,4-.2f*i,danger);
    }
  }
  void ReviewNotes(Sample current,int hit){
    Box(1136,139,384,576,Rgb(0x0b2232,.96f));
    Box(1136,139,384,3,gold);
    Text(1163,166,324,32,"飞行记录　/　"+selectedId.ToString("00"),19,gold,true);
    Text(1163,206,330,47,selected.title,29,Color.white,true);
    Text(1163,263,330,35,"剩余装甲　"+current.hp+"　　飞行 "+current.time.ToString("F2")+" 秒",18,cloud);
    Box(1163,319,330,1,Rgb(0x78959e,.50f));
    string cause="未受击",advice="观察弹道，提前为转向留出空间。",detail="记录时段内";
    if(hit>=0){
      var h=samples[ReviewIndex(hit)];
      detail="受击　"+h.time.ToString("F2")+" 秒";
      float dx=0;
      if(h.Directional){
        dx=-Mathf.Sin(h.heading);
        float dy=-Mathf.Cos(h.heading);
        string from=(Mathf.Abs(dx)>.38f?dx<0?"左":"右":"")+(Mathf.Abs(dy)>.38f?dy<0?"上":"下":"");
        detail+="　/　"+from+"方来袭";
      }
      switch(h.hurt){
        case "impact":cause="碰撞或范围伤害";advice="远离敌机，避开地面标示的危险区。";break;
        case "fuse":cause="定时空爆弹";advice="炮弹离膛后立即飞出引信圈。";break;
        case "mine":cause="浮雷";advice="投放后先扫雷，或从两枚雷之间穿过。";break;
        case "flame":cause="喷火阵地";advice="从火舌侧面绕开，投弹摧毁阵地。";break;
        case "tracer":cause="曳光弹";advice="短距离横移，避开连续机枪扫射。";break;
        case "flak":cause="高射炮火";advice="拉远距离，从扇形弹幕的间隙穿过。";break;
        case "shell":cause="炮弹";advice="等炮口锁定，再沿垂直弹道方向躲避。";break;
        default:cause="敌方火力";advice="沿弹道的垂直方向离开火力线。";break;
      }
      if(Mathf.Abs(h.position.x)>FlightSpace.Width*.42f)advice="贴边时退路有限，提前向中场转移。";
      else if(Mathf.Abs(dx)>.9f)advice="横向火力来袭，向上或向下错位。";
    }
    Text(1163,343,330,33,detail,18,cloud);
    Text(1163,382,330,45,cause,30,hit>=0?danger:sea,true);
    Text(1163,449,330,32,"战术建议",18,gold,true);
    Text(1163,489,336,32,advice,17,Color.white);
    if(hit>=0&&Button(1163,546,330,48,"定位受击前一秒",false,true,18)){
      reviewFocus=hit;
      reviewTime=Mathf.Max(samples[ReviewIndex(0)].time,samples[ReviewIndex(hit)].time-1);
      reviewPlaying=true;
    }
    Box(1163,620,330,1,Rgb(0x78959e,.50f));
    Text(1163,644,111,38,"● 本机",17,sea,true);
    Text(1268,644,111,38,"● 敌火",17,danger,true);
    Text(1376,644,120,38,"□ 地面 / 舰船",17,gold,true);
  }
  void ReviewGui(){
    float first=samples[ReviewIndex(0)].time,last=samples[ReviewIndex(reviewCount-1)].time;
    float span=Mathf.Max(.001f,last-first);
    var e=Event.current;
    if(reviewPlaying)reviewTime=Mathf.Min(last,reviewTime+(Time.unscaledTime-reviewClock)*.5f);
    reviewClock=Time.unscaledTime;
    if(reviewTime>=last)reviewPlaying=false;
    var strip=new Rect(80,733,1024,46);
    if(e.type==EventType.MouseDown&&e.button==0&&strip.Contains(e.mousePosition))reviewDragging=true;
    if(reviewDragging&&(e.type==EventType.MouseDown||e.type==EventType.MouseDrag||e.type==EventType.MouseUp)){
      reviewFocus=-1;
      reviewPlaying=false;
      reviewTime=Mathf.Lerp(first,last,(e.mousePosition.x-strip.x)/strip.width);
      if(e.type==EventType.MouseUp)reviewDragging=false;
      e.Use();
    }
    // A previous hit can be closer during the one-second lead-in.
    if(reviewFocus>=0&&reviewTime>=samples[ReviewIndex(reviewFocus)].time)reviewFocus=-1;
    int index=0,hit=reviewFocus;
    Box(0,0,1600,900,Rgb(0x031221,.96f));
    Text(80,48,260,62,"战术复盘",41,Color.white,true);
    Text(307,59,740,48,"飞行记录仪　/　末段 "+span.ToString("F1")+" 秒　·　半速回看",20,gold,true);
    Box(80,754,1024,5,Rgb(0x425968));
    float pos=1024*(reviewTime-first)/span;
    Box(80,754,pos,5,sea);
    for(int i=0;i<reviewCount;i++){
      var s=samples[ReviewIndex(i)];
      if(s.time<=reviewTime)index=i;
      if(s.hurt==null)continue;
      Box(78+1024*(s.time-first)/span,744,4,25,danger);
      if(reviewFocus<0&&(hit<0||Mathf.Abs(s.time-reviewTime)<Mathf.Abs(samples[ReviewIndex(hit)].time-reviewTime)))hit=i;
    }
    Dot(80+pos,756,7,gold);
    Text(80,787,790,46,"拖动时间轴定位　　红线标出受击时刻　　虚线标出来袭方向",18,cloud);
    Text(874,787,230,46,(reviewTime-first).ToString("F2")+" / "+span.ToString("F2")+" 秒",20,sea,true,TextAnchor.MiddleRight);
    if(e.type==EventType.Repaint)ReviewScope(index,hit);
    ReviewNotes(samples[ReviewIndex(index)],hit);
    if(Button(1136,756,185,64,reviewPlaying?"暂停":reviewTime>=last?"重新回看":"继续慢放",true)){
      if(reviewTime>=last)reviewTime=first;
      reviewPlaying=!reviewPlaying;
    }
    if(Button(1335,756,185,64,"返回结算"))CloseReview();
  }
}
