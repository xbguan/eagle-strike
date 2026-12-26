using UnityEngine;

public sealed partial class Sortie {
  bool workshopSupports,turning;
  string workshopNotice;
  float elevation,zoom;
  Texture2D workshopShade;
  readonly Texture2D[] silhouettes=new Texture2D[6];
  readonly int[] accents={0xc35540,0xf8b346,0x76b7dc,0xce9763,0xcdd7df,0xa0abb9};
  readonly string[] specialty={
    "双联机枪，装甲与机动均衡。","短翼轻装，快速变向拦截编队。","折翼舰载机，携带更多炸弹。",
    "双联机枪连射，机鼻重炮隔轮开火。","双发动机与加厚装甲，适合持久战。","双尾夜战机，武器强化持续 14 秒。"
  };
  void ResetWorkshop(){
    workshopSupports=false;
    ResetView();
    ChartArt();
    if(workshopShade)return;
    workshopShade=Layer(200,120,(x,y)=>{
      float right=Mathf.SmoothStep(0,.995f,(x-.42f)/.235f);
      float edge=Mathf.Max(Mathf.SmoothStep(.96f,0,y/.24f),Mathf.SmoothStep(0,.98f,(y-.66f)/.34f));
      return Rgb(0x061420,1-(1-right)*(1-edge));
    });
    for(int i=0;i<6;i++){
      silhouettes[i]=Layer(144,92,(u,v)=>{
        float x=Mathf.Abs(u-.5f)*72,y=(v-.5f)*46;
        bool body=y>-21&&y<21&&x<Mathf.Min((21+y)*.8f,Mathf.Min(4-(y+15)*.074f,Mathf.Abs(y-21)*.6f));
        bool tail=y>12+x*.26f&&y<17+x*.1f&&x<11;
        bool wing;
        switch(i){
          case 1:wing=x<24&&y>-11+x*.32f&&y<3-x*.085f;break;
          case 2:wing=x<31&&y>-12+Mathf.Min(x*.42f,7-Mathf.Abs(x-13)*.22f+Mathf.Max(0,x-23)*.8f)&&y<3-Mathf.Abs(x-13)*.13f;break;
          case 3:wing=x<30&&y>-14+x*.18f&&y<4-x*.04f||x>17&&x<20&&y>-16&&y<2;break;
          case 4:wing=x<34&&y>-14+x*.25f&&y<3-x*.08f||Mathf.Abs(x-11.5f)<3.8f&&y>-17&&y<5;break;
          case 5:wing=x<32&&y>-13+x*.37f&&y<3+x*.065f||x>10&&x<15&&y>-9&&y<19||x<18&&y>12&&y<17;break;
          default:wing=x<31&&y>-14+x*.23f+Mathf.Max(0,x-27)&&y<4-x*.1f;break;
        }
        return body||wing||tail?Color.white:Color.clear;
      });
    }
  }
  float bayEntry;
  void ResetView(){
    bayEntry=Time.unscaledTime;
    workshopNotice=null;
    turning=false;
    hangarYaw=39;
    elevation=21;
    zoom=1;
  }
  void WorkshopPreview(){
    cam.orthographic=false;
    cam.fieldOfView=29/zoom;
    cam.transform.rotation=Quaternion.Euler(elevation,180,0);
    cam.transform.position=new Vector3(0,16,0)-cam.transform.forward*184+cam.transform.right*(32/zoom);
    hero.transform.SetPositionAndRotation(new Vector3(0,16,Mathf.SmoothStep(-58,0,(Time.unscaledTime-bayEntry)/.67f)),Quaternion.Euler(-10.31f,hangarYaw,0));
    var deck=bay.GetComponent<FlightBay>();
    deck.Park(menu.active,hangarYaw);
    deck.Service(menu.plane.bombs,menu.plane.gun,menu.plane.support);
    hero.transform.localScale=Vector3.one;
    fleet.Animate(hero,Time.unscaledTime*.015f,0,0,false,0,0);
  }
  void Turntable(){
    var e=Event.current;
    bool over=new Rect(0,99,950,570).Contains(e.mousePosition);
    if(e.type==EventType.MouseDown&&over&&e.button==0){
      if(e.clickCount==2)ResetView();
      else turning=true;
      e.Use();
    }else if(e.type==EventType.ScrollWheel&&over){
      zoom=Mathf.Clamp(zoom*Mathf.Exp(-e.delta.y*.033f),.88f,1.46f);
      e.Use();
    }else if(e.type==EventType.MouseDrag&&turning){
      hangarYaw-=e.delta.x*.36f;
      elevation=Mathf.Clamp(elevation+e.delta.y*.16f,8,70);
      e.Use();
    }else if(e.rawType==EventType.MouseUp)turning=false;
  }
  void FleetTabs(){
    Text(64,672,490,48,"拖动环视 · 滚轮缩放 · 双击复位",18,Color.white,true);
    for(int i=0;i<menu.paints.Length;i++){
      float x=593+i*108;
      bool on=menu.plane.livery==i;
      if(Tab(x,672,102,48,"　　"+menu.paints[i],18,on?gold:Color.white,Rgb(0x061625,.84f))){
        workshopNotice=null;
        Change(4,i);
      }
      EdgeBox(x,672,102,48,on?gold:Rgb(0xb5cddd,.28f));
      Box(x+17,686,20,20,Rgb(i==0?0xfaf3df:i==1?0x596440:0x173752));
      Box(x+27,686,10,20,Rgb(i==0?0xb73729:i==1?0x332f23:0x93bbdc));
    }
    for(int i=0;i<menu.names.Length;i++){
      float x=64+i*142.6f;
      bool on=menu.active==i;
      var rect=new Rect(x,738,135,117);
      var color=on?Rgb(0xffdfa2):Rgb(0xc9d9e0);
      Box(x,738,135,117,on?Rgb(0x56350f,.79f):Rgb(0x061725,.82f));
      if(rect.Contains(Event.current.mousePosition))Box(x,738,135,117,Rgb(0xffffff,.1f));
      EdgeBox(x,738,135,117,on?gold:Rgb(0xb5cddd,.27f));
      Box(x,852,135,3,on?gold:Rgb(0x47616e));
      GUI.color=color;
      GUI.DrawTexture(new Rect(x+22.5f,750,90,57.5f),silhouettes[i]);
      GUI.color=Color.white;
      for(int j=-1;j<=1;j+=2)Box(x+64.5f+j*23,771,6,8,Rgb(accents[i]));
      Text(x,807,135,41,menu.names[i],20,color,true,TextAnchor.MiddleCenter);
      if(Tap(rect)){ResetView();Change(2,i);}
    }
  }
  void SupportSymbol(int i,float y,Color tint){
    var matrix=GUI.matrix;
    void Stroke(float a,float b,float c,float d){
      var dir=new Vector2(c-a,d-b);
      GUI.matrix=matrix*Matrix4x4.TRS(new Vector3(998+a,y+36+b,0),Quaternion.Euler(0,0,Mathf.Atan2(dir.y,dir.x)*Mathf.Rad2Deg),Vector3.one);
      Box(-1,-1.5f,dir.magnitude+2,3,tint);
    }
    if(i==0){
      for(int s=-1;s<=1;s+=2){
        Stroke(0,-17,9*s,0);Stroke(9*s,0,17*s,5);Stroke(17*s,5,17*s,11);
        Stroke(17*s,11,2*s,7);Stroke(2*s,7,2*s,14);Stroke(2*s,14,6*s,18);Stroke(17*s,-15,17*s,-7);
      }
      Stroke(-6,18,6,18);
    }else if(i==1){
      Stroke(-16,13,16,13);Stroke(-10,13,-10,3);Stroke(10,13,10,3);
      Stroke(-10,3,-4,-2);Stroke(-4,-2,4,-2);Stroke(4,-2,10,3);
      Stroke(0,-2,11,-18);Stroke(6,-2,17,-18);Stroke(-14,-9,-9,-4);
    }else if(i==2){
      Stroke(-12,12,15,-15);Stroke(-17,17,-12,4);Stroke(-17,17,-4,12);
      Stroke(-6,-3,3,6);Stroke(-3,-14,-1,-8);Stroke(10,1,16,3);
    }else{
      Stroke(-14,1,-10,11);Stroke(-10,11,-4,15);Stroke(-4,15,6,15);Stroke(6,15,13,8);
      Stroke(13,8,15,-1);Stroke(15,-1,7,-12);Stroke(7,-12,4,-4);Stroke(4,-4,0,-20);
      Stroke(0,-20,-6,-4);Stroke(-6,-4,-6,1);Stroke(-6,1,-12,-5);Stroke(-12,-5,-14,1);
    }
    GUI.matrix=matrix;
  }
  void WorkshopRows(){
    var active=System.Array.Find(menu.supports,p=>p.mounted);
    string tip=menu.parts<80?"零件不足 · 完成战役或生存挑战可获得零件":"升级仅作用于本机 · 每 150 分获得 1 零件，通关另奖 80";
    if(Tab(976,330,92,56,"机体升级",21,workshopSupports?cloud:gold,Color.clear)){
      workshopSupports=false;workshopNotice=null;
    }
    float width=active==null?92:165;
    if(Tab(1101,330,width,56,active==null?"支援装备":"支援 · "+active.name,21,workshopSupports?gold:cloud,Color.clear)){
      workshopSupports=true;workshopNotice=null;
    }
    Box(workshopSupports?1101:976,384,workshopSupports?width:92,3,gold);
    if(workshopSupports)tip=active==null?"点选一种自动支援 · 单机独立挂载，升级全机型共享":"间隔 "+active.interval.Split('→')[0].TrimEnd().Replace(" 秒","")+" 秒 · 再点卸下 · 升级全机型共享";
    var rows=workshopSupports?menu.supports:menu.mods;
    for(int i=0;i<rows.Length;i++){
      var item=rows[i];
      float y=388+i*74;
      bool afford=item.price>0&&menu.parts>=item.price;
      string price=item.price==0?"已满级":"升级　"+item.price;
      Color accent=afford?gold:Rgb(0x839199);
      Box(976,y,544,1,Rgb(0xc0cfd6,.26f));
      if(workshopSupports){
        var mount=new Rect(976,y+1,375,72);
        if(item.mounted||mount.Contains(Event.current.mousePosition))Box(976,y+1,375,72,Rgb(0xffbb44,.12f));
        SupportSymbol(i,y,item.mounted?gold:cloud);
        Text(1037,y+4,310,36,item.name+"　Lv."+item.level,21,item.mounted?gold:Color.white,true);
        Text(1037,y+36,310,31,item.note,17,cloud);
        if(Tap(mount))Change(5,i);
        Box(1357,y+2,163,69,Rgb(0xffcb66,.09f));
        EdgeBox(1357,y+2,163,69,accent);
        Text(1357,y+7,163,33,price,19,accent,true,TextAnchor.MiddleCenter);
        Text(1357,y+36,163,27,item.interval,15,accent,true,TextAnchor.MiddleCenter);
        if(afford&&Tap(new Rect(1357,y+2,163,69)))Change(6,i);
      }else{
        var row=new Rect(976,y,544,74);
        if(afford&&row.Contains(Event.current.mousePosition))Box(976,y,544,74,Rgb(0xffffff,.08f));
        Text(976,y+9,165,45,item.name,21,Color.white,true);
        for(int j=0;j<3;j++)Box(976+37*j,y+52,33,5,j<item.level?gold:Rgb(0x647685,.55f));
        Text(1147,y,202,74,item.value,20,cloud,true);
        Box(1351,y+12,169,51,Rgb(0xffcb66,.09f));
        EdgeBox(1351,y+12,169,51,accent);
        Text(1351,y+12,169,51,price,20,accent,true,TextAnchor.MiddleCenter);
        if(afford&&Tap(row)){
          int before=item.level;
          Change(3,i);
          int level=menu.mods[i].level;
          if(level>before)workshopNotice=item.name+"已升至 "+level+" 级　·　已保存";
        }
      }
    }
    Box(976,684,544,1,Rgb(0xc0cfd6,.26f));
    var job=menu.jobs[selectedId-1];
    if((fromMap||route!=2)&&job.armed&&!job.cleared)tip="本关支线要求不挂支援 · 点选已挂装备即可卸下";
    Text(976,686,544,45,workshopNotice??tip,17,workshopNotice==null?cloud:gold);
  }
  void HangarGui(){
    GUI.DrawTexture(new Rect(0,0,1600,900),workshopShade);
    if(IconButton("closeMap",80,41)){LeaveBay();return;}
    Text(159,37,344,58,"战 机 机 库",30,Rgb(0xfff2db),true);
    Text(1100,37,420,58,"零件　"+menu.parts.ToString("N0"),22,gold,true,TextAnchor.MiddleRight);
    Turntable();
    FleetTabs();
    var plane=menu.plane;
    Text(976,163,544,49,plane.code+"　/　"+plane.role,22,gold,true);
    Text(976,204,544,78,plane.name,56,Rgb(0xfff9e9),true);
    Text(976,280,544,44,specialty[menu.active],19,cloud);
    Letter(65,608,730,44,"强袭专长   /   "+plane.specialty,20,gold,true);
    WorkshopRows();
    string equip=menu.equipped!=menu.active?"装备 "+plane.name:fromMap?"返回航线":"返回基地";
    if(Tab(976,740,187,68,equip,20,Color.white,Rgb(0x132b3c))){Change(7,0);LeaveBay();return;}
    EdgeBox(976,740,187,68,Rgb(0x8193a0));
    var m=menu.jobs[selectedId-1];
    bool survival=!fromMap&&route==2;
    bool locked=!survival&&m.access=="locked";
    bool attack=!survival&&!side&&m.access=="open"&&(fromMap?assaultSelected:route==4);
    string name=locked?"尚未解锁":m.access=="practice"?"自由练习":side?"支线出击":attack||menu.index==3?"强袭出击":"开始出击";
    if(locked)Box(1176,740,344,73,Rgb(0x405261));
    else GUI.DrawTexture(new Rect(1176,740,344,73),launchArt);
    if(Tab(1176,740,344,70,survival?"生存出击　›":m.id.ToString("00")+"　"+name+"　›",23,locked?cloud:ink,Color.clear,!locked)){
      Change(7,0);Launch(m.id,survival?2:side?1:attack?4:0);
    }
  }
}
