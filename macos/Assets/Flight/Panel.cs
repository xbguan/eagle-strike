using UnityEngine;

public sealed partial class Sortie {
  Font font;
  GUIStyle label;
  float panelOpacity=1;
  Texture2D shade,hudShade,radioShade,mist;
  static readonly Color gold=new Color(1f,.727f,.25f);
  static readonly Color ink=Rgb(0x09141b);
  static readonly Color cloud=new Color(.74f,.825f,.85f);
  static readonly Color sea=new Color(.47f,.9f,.84f);
  static readonly Color panel=Rgb(0x07121a,.91f);
  void SetupGui(){
    font=Font.CreateDynamicFontFromOSFont(new[]{"PingFang SC","Heiti SC","Arial Unicode MS","Arial"},28);
    // Leave the flight corridor clear. Snow and muzzle flashes need extra
    // contrast behind the score and task column, especially below the bars.
    hudShade=Layer(128,48,(x,y)=>{
      float side=(1-Mathf.SmoothStep(0,1,(x-.20f)/.13f))*(1-Mathf.SmoothStep(0,1,(y-.68f)/.32f));
      return Rgb(0x001325,Mathf.Max(.72f*(1-y)*(1-y),.67f*side));
    });
    radioShade=Layer(96,2,(x,y)=>Rgb(0x081d2a,.965f*Mathf.SmoothStep(0,1,Mathf.Min(x,1-x)/.15f)));
    mist=Layer(384,160,(x,y)=>{
      float value=0,scale=4;
      for(int i=0;i<5;i++){
        value+=(Mathf.PerlinNoise(x*scale*2,y*scale)-.46f)*4/scale;
        scale*=2;
      }
      float edge=16*x*y*(1-x)*(1-y);
      return Rgb(0xe5edf3,Mathf.Clamp01(value+.31f)*edge*edge*.58f);
    });
    shade=Layer(160,90,(x,y)=>{
      float edge=Mathf.Clamp01((y-.73f)/.27f)*.77f+Mathf.Clamp01((.24f-y)/.24f)*.15f;
      float left=x<.26f?Mathf.Lerp(.99f,.914f,x/.26f):Mathf.Lerp(.914f,.12f,(x-.26f)/.39f);
      return new Color(.013f,.021f,.028f,1-(1-left)*(1-edge));
    });
  }
  void Box(float x,float y,float w,float h,Color color){
    color.a*=panelOpacity;
    GUI.color=color;
    GUI.DrawTexture(new Rect(x,y,w,h),Texture2D.whiteTexture);
    GUI.color=Color.white;
  }
  void Text(float x,float y,float w,float h,string s,int size,Color color,bool bold=false,TextAnchor align=TextAnchor.MiddleLeft){
    label.fontSize=size;label.alignment=align;label.fontStyle=bold?FontStyle.Bold:FontStyle.Normal;
    color.a*=panelOpacity;
    label.normal.textColor=color;
    GUI.Label(new Rect(x,y,w,h),s,label);
  }
  bool Button(float x,float y,float w,float h,string text,bool primary=false,bool enabled=true,int fontSize=21){
    var rect=new Rect(x,y,w,h);
    bool hover=enabled&&rect.Contains(Event.current.mousePosition);
    var bg=primary?gold:panel;
    if(!enabled)bg=new Color(.09f,.14f,.17f,.8f);
    else if(hover)bg=primary?new Color(1,.84f,.45f):new Color(.14f,.26f,.30f);
    Box(x,y,w,h,bg);
    if(!primary)Box(x,y+h-1,w,1,hover?gold:new Color(.47f,.68f,.74f,.45f));
    Text(x+5,y,w-10,h,text,fontSize,enabled?(primary?ink:Color.white):new Color(.48f,.57f,.61f),true,TextAnchor.MiddleCenter);
    return enabled&&GUI.Button(rect,GUIContent.none,GUIStyle.none);
  }
  void Letter(float x,float y,float width,float height,string s,int size,Color color,bool bold=false,TextAnchor align=TextAnchor.MiddleLeft){
    Text(x+1.3f,y+2,width,height,s,size,Rgb(0x03111c,.89f),bold,align);
    Text(x,y,width,height,s,size,color,bold,align);
  }
  string Totals(){
    int passed=0,stars=0;
    foreach(var m in menu.jobs){if(m.stars>0)passed++;stars+=m.stars;}
    return passed+" / 22 已通关    ★ "+stars+" / 66";
  }
  readonly System.Collections.Generic.Dictionary<string,Texture2D> art=new System.Collections.Generic.Dictionary<string,Texture2D>();
  bool chooseMode;
  Texture2D ThemeTexture(string key){
    if(!art.TryGetValue(key,out var t)){
      t=Resources.Load<Texture2D>("Theme/"+key);
      // IMGUI handles display conversion after blending in a linear project.
      // Match sRGB design tokens, including the transparent edges of the SVGs.
      if(t&&t.isReadable){
        var pixels=t.GetPixels32();
        var lut=new byte[256];
        for(int i=0;i<256;i++)lut[i]=(byte)Mathf.RoundToInt(255*Mathf.GammaToLinearSpace(i/255f));
        for(int i=0;i<pixels.Length;i++){
          Color32 c=pixels[i];
          pixels[i]=new Color32(lut[c.r],lut[c.g],lut[c.b],c.a);
        }
        t.SetPixels32(pixels);t.Apply(true,true);
      }
      art[key]=t;
    }
    return t;
  }
  void Graphic(string key,float x,float y,float w,float h,float alpha=1){
    if(Event.current.type!=EventType.Repaint)return;
    var t=ThemeTexture(key);
    GUI.color=new Color(1,1,1,alpha*panelOpacity);
    GUI.DrawTexture(new Rect(x,y,w,h),t);
    GUI.color=Color.white;
  }
  bool IconButton(string key,float x,float y,float w=51,float h=51){
    var r=new Rect(x,y,w,h);
    Graphic(key,x,y,w,h);
    if(Event.current.type==EventType.Repaint&&r.Contains(Event.current.mousePosition))Dot(x+w*.5f,y+h*.5f,h*.48f,Rgb(0xffe4a7,.12f*panelOpacity));
    return Tap(r);
  }
  void HomeBackdrop(float alpha){
    GUI.color=new Color(1,1,1,alpha);
    GUI.DrawTexture(new Rect(0,0,1600,900),shade);
    float clock=Time.unscaledTime;
    GUI.DrawTexture(new Rect(1140+Mathf.Sin(clock*.12f)*110,58+Mathf.Sin(clock*.29f)*45,780,322),mist);
    GUI.DrawTexture(new Rect(1110+Mathf.Cos(clock*.19f)*110,565+Mathf.Sin(clock*.23f)*40,680,310),mist);
    GUI.color=Color.white;
  }
  void HomeGui(){
    HomeBackdrop(1);
    Graphic("Emblem",85,111,547,224);
    HomeControls();
  }
  void HomeControls(){
    var old=GUI.matrix;
    var slant=Matrix4x4.identity;slant.m01=-.17f;slant.m03=63;
    GUI.matrix=old*slant;
    Letter(126,352,170,39,"MISSION "+selectedId.ToString("00"),22,Rgb(0xffb432),true);
    GUI.matrix=old;
    Box(288,359,2,26,Rgb(0xffffff,.43f));
    Letter(311,352,600,39,selected.title,26,Color.white,true);
    Letter(127,400,665,32,"飞越"+selected.intro+"，"+selected.order+"。",19,Rgb(0xd6e7f1));
    string action=selected.access=="practice"?"Practice":selected.stars>0?"Retry":"Launch";
    if(!chooseMode&&new Rect(121,461,298,80).Contains(Event.current.mousePosition))Graphic(action,112,450,316,95);
    else Graphic(action,112,452,316,95);
    Graphic("Routes",436,477,141,45);
    Letter(129,551,655,32,Totals(),17,Rgb(0xd9ded9));
    Graphic("Base",126,606,474,90);
    Letter(199,653,161,28,menu.plane.name+" · "+menu.parts+" 零件",15,Rgb(0xc4d3d8));
    Letter(444,653,154,28,menu.wave>0?"最高 "+menu.wave+" 波 · "+menu.best:"每五波挑战首领",15,Rgb(0xc4d3d8));
    Graphic("Guide",120,822,373,33);
    PilotRecord();
    if(!chooseMode){
      if(Tap(new Rect(121,461,298,80))){Launch(selectedId);return;}
      if(Tap(new Rect(436,477,141,45))){OpenMap();return;}
      if(Tap(new Rect(127,607,226,88))){Hangar();return;}
      if(Tap(new Rect(373,607,226,88))){Launch(1,2);return;}
    }
    if(Tab(977,36,230,51,"飞行员 · "+profiles.Name+"  ▾",17,cloud,Rgb(0x061a28,.88f)))OpenProfiles();
    if(menu.index==3?Tab(1219,36,146,51,"战役 · 王牌 ▾",18,gold,ink):IconButton("mode"+menu.index,1219,36,146))chooseMode=!chooseMode;
    Utilities(true);
    if(!chooseMode)return;
    for(int i=0;i<difficulty.Length;i++){
      if(Tab(1219,92+46*i,146,46,"战役 · "+difficulty[i],18,i==menu.index?gold:cloud,ink)){
        chooseMode=false;rules.Change(1,i);selectedId=menu.checkpoint;Save();Brief();
      }
    }
    if(Event.current.type==EventType.MouseDown&&!new Rect(1215,30,158,251).Contains(Event.current.mousePosition))chooseMode=false;
  }
  void Utilities(bool home){
    if(home){
      if(SettingsButton()){chooseMode=false;settingsOpen=true;}
    }else if(IconButton(music?"sound":"muted",page==Page.Playing?1376:1439,36))ToggleMusic();
    if(IconButton("full",page==Page.Playing?1438:1501,36))Screen.fullScreen=!Screen.fullScreen;
  }
  void Change(int action,int n){
    rules.Change(action,n);
    Save();
    if(action==2||action==4)SetHero();
  }
  static readonly string[] drillTask={"拆除炮位　0/2","拆除炮位　1/2","炮位全毁　·　集中火力"};
  bool bossPanelRight;
  int shownScore=-1,shownBombs=-1;
  string scoreText,bombText;
  // Populate the dynamic font before an award or a new sector first appears.
  // Use the same face, weight and pixel sizes as PaintFlight.
  void WarmFlightText(){
    if(!font||!font.dynamic)return;
    const string digits="0123456789";
    font.RequestCharactersInTexture(radioGlyphs+reports[selected.id-1]+selected.gambit,17,FontStyle.Bold);
    font.RequestCharactersInTexture(digits+"强袭×擦弹精准"+selected.operation+selected.gambit,16,FontStyle.Bold);
    font.RequestCharactersInTexture("首领训练击破拆除炮位全毁集中火力练习不计战役进度",16,FontStyle.Bold);
    font.RequestCharactersInTexture("左右炮",14,FontStyle.Bold);
    font.RequestCharactersInTexture("已摧毁",14,FontStyle.Normal);
    font.RequestCharactersInTexture(digits,30,FontStyle.Bold);
    font.RequestCharactersInTexture(digits,24,FontStyle.Bold);
    font.RequestCharactersInTexture("+"+digits,20,FontStyle.Bold);
    font.RequestCharactersInTexture(digits+"%　警戒第波击破"+selected.boss+
      (side?selected.sideRoute:selected.route),18,FontStyle.Bold);
    font.RequestCharactersInTexture(digits+"★◇✓/　·×护送友机编队停火秒延迟首轮地面舰炮已救援呼叫投弹次超限（）"+frame.goal+frame.task,16,FontStyle.Bold);
    font.RequestCharactersInTexture(digits+"s盾标出现✓时投弹破甲目标·需炸或穿炮拾取蓝色武器箱翼炮火箭弹散射机枪激光喷焰支援",17,FontStyle.Bold);
    // Pickups move warnings from the center to the flank. Warm both sizes.
    string warning=digits+" ·　/连击侧翼横扫上下避开纵向炮击横移脱离高射空爆飞引信圈炮位锁定点"+
      "夹击三处爆雷暴区拦截领机呼叫增援指挥击落压制编队战斗停火秒补给达标后首领备用弹"+
      "抢先阻止布雷浮雷绕开红圈扫射拆除导弹护送友机推迟首次开火两侧翼炮核心破甲"+
      "武器与炸弹成功首击受阻夺取空投注意地面双联防空机枪车队掩护射速已未果完整"+
      "反击受阻集中火力友机抵达延迟测距站光源中断炮击潜艇下潜朝水下艇影破甲"+
      "专列车钩断开机车摧毁制动电台油库信号减速首领调度备用弹射线脱离引擎"+
      "屋顶火箭窗口喷火机枪楼横移或投弹摧毁锁定击落导弹避开点射封锁阵地"+
      string.Concat(bombOrders)+string.Concat(gunOrders)+selected.operation+selected.gambit;
    font.RequestCharactersInTexture(warning,16,FontStyle.Bold);
    font.RequestCharactersInTexture(warning,18,FontStyle.Bold);
    font.RequestCharactersInTexture("任务完成战机损毁",54,FontStyle.Bold);
  }
  void Hud(){
    // Buttons need every IMGUI event. The rest of the flight overlay is display only.
    if(Event.current.type==EventType.Repaint){
      if(automated)hudBegin=System.Diagnostics.Stopwatch.GetTimestamp();
      PaintFlight();
      if(automated)hudEnd=System.Diagnostics.Stopwatch.GetTimestamp();
    }
    Utilities(false);
    if(IconButton("pause",1501,36))Pause();
  }
  void PaintFlight(){
    var f=frame;
    WeatherOverlay(f);
    // Drift along the margins, leaving the active flight corridor clear.
    GUI.color=new Color(1,1,1,.63f);
    float cloud=(f.distance*1.16f+f.time*9)%1160;
    for(int edge=0;edge<2;edge++){
      float y=(cloud+edge*590+120)%1160-520;
      float x=edge==0?-382:1300;
      GUI.DrawTexture(new Rect(x,y,674,535),mist);
      if(y< -260)GUI.DrawTexture(new Rect(x,y+1160,674,535),mist);
    }
    GUI.color=Color.white;
    // Match the desktop HUD. Keep the weapon brackets unobstructed during entry.
    if(!f.boss||lastBoss.x>130)bossPanelRight=false;
    else if(lastBoss.x< -130)bossPanelRight=true;
    bool supply=false;
    if(!f.boss&&f.pickups!=null)foreach(var item in f.pickups)
      if(item.y>0&&item.y<206&&Mathf.Abs(item.x)<265){supply=true;break;}
    bool flank=f.boss||f.incoming||supply;
    float centre=flank?(bossPanelRight||f.incoming?1356:244):800;
    float top=flank?188:38, width=flank?392:498;
    float left=centre-width*.5f;
    foreach(var reward in effects.Rewards)if(reward.Text!=null){
      float x=748+reward.X*1.125f,y=reward.Y*1.125f-31-68*reward.Age;
      if(x+104>left&&x<left+width&&y+30>top&&y<top+120)continue;
      float fade=Mathf.Clamp01((.84f-reward.Age)*4);
      Text(x+1,y+2,104,30,reward.Text,20,new Color(0,0,0,fade),true,TextAnchor.MiddleCenter);
      Text(x,y,104,30,reward.Text,20,new Color(1,.91f,.68f,fade),true,TextAnchor.MiddleCenter);
    }
    GUI.DrawTexture(new Rect(0,0,1600,216),hudShade);
    if(f.score!=shownScore){shownScore=f.score;scoreText=f.score.ToString("D7");}
    var matrix=GUI.matrix;
    var skew=Matrix4x4.identity;
    skew.m01=-.24f;
    skew.m03=15;
    GUI.matrix=matrix*skew;
    Letter(48,27,380,48,scoreText,30,Color.white,true);
    for(int i=0;i<f.player.maxHp;i++){
      Box(55+i*30,79,30,15,f.player.hp<3?Rgb(0x512617):ink);
      Box(57+i*30,81,26,11,i<f.player.hp?(f.player.hp<3?Rgb(0xff8067):Rgb(0x59f4b0)):Rgb(0x0b2637));
    }
    GUI.matrix=matrix;
    bool drill=route==5;
    Letter(48,103,499,26,drill?"首领训练　·　击破首领":f.goal,16,!drill&&f.goalMet?Rgb(0xffda7e):Rgb(0xf8f3df),true);
    bool task=!string.IsNullOrEmpty(f.task);
    int broken=(lastBoss.port<=0?1:0)+(lastBoss.starboard<=0?1:0);
    if(task)Letter(48,134,499,26,drill?(lastBoss.capacity>0?drillTask[broken]:"练习不计战役进度"):f.task,16,Rgb(0xabecf0),true);
    if(!string.IsNullOrEmpty(f.power))Letter(48,task?165:134,475,29,f.power,17,Rgb(0xabf4ff),true);
    Letter(left,top,width,35,f.phase,18,Color.white,true,TextAnchor.MiddleCenter);
    skew.m03=.24f*(top+41.5f);
    GUI.matrix=matrix*skew;
    Box(left,top+37,width,9,ink);
    Box(left+1,top+38,(width-2)*Mathf.Clamp01(f.progress),7,f.boss?Rgb(0xf06234):gold);
    if(f.boss){
      Box(centre-2,top+37,3.5f,9,ink);
      if(selectedId==22)Box(left+1+(width-2)*.24f,top+37,3.5f,9,ink);
    }else if(route!=2){
      var marks=side?selected.sideMarks:selected.marks;
      if(marks!=null)foreach(var mark in marks)Box(left+1+(width-2)*mark,top+35,2,12,Rgb(0xffe8a7));
    }
    GUI.matrix=matrix;
    FlightIntel(f,centre,top,width);
    string order=FlightOrder(f);
    if(!string.IsNullOrEmpty(order)){
      int size=flank?16:18;
      float span=Mathf.Min(width,(order.Length+4)*size);
      GUI.DrawTexture(new Rect(centre-span*.5f,top+55,span,34),radioShade);
      Text(centre-span*.5f+2,top+55,span-4,34,order,size,Rgb(0xffdf95),true,TextAnchor.MiddleCenter);
    }
    float bx=leftBomb?48:1445;
    bool near=(leftBomb?-f.player.x:f.player.x)>FlightSpace.Width*.5f-146&&f.player.y>642;
    bool ready=f.player.bombs>0&&(f.bombs==null||f.bombs.Length==0);
    float alpha=near?.32f:1;
    Graphic("bomb",bx,800,99,64,ready?alpha:alpha*.78f);
    if(f.player.bombs!=shownBombs){shownBombs=f.player.bombs;bombText=shownBombs.ToString();}
    Dot(bx+69,831,17,Rgb(0x06131B,near?.55f:.74f));
    Text(bx+54,800,30,62,bombText,24,Rgb(shownBombs>0?0xffd779:0xc3d2db,near?.86f:1),true,TextAnchor.MiddleCenter);
    if(f.status!="playing")Letter(400,367,800,110,f.status=="won"?"任务完成":"战机损毁",54,Color.white,true,TextAnchor.MiddleCenter);
  }
  void OnGUI(){
    if(!hero||viewport.width<=0)return;
    // A click that dismissed the opening cannot also press a menu button.
    if(openingSkipped&&Event.current.type==EventType.MouseDown){Event.current.Use();return;}
    if(label==null)label=new GUIStyle(GUI.skin.label){font=font,clipping=TextClipping.Clip,wordWrap=false,padding=new RectOffset()};
    float scale=viewport.width/1600;
    var old=GUI.matrix;
    GUI.matrix=Matrix4x4.TRS(new Vector3(viewport.x,viewport.y,0),Quaternion.identity,new Vector3(scale,scale,1));
    bool modal=settingsOpen||profilesOpen;
    GUI.enabled=!modal;
    if(reviewOpen)ReviewGui();
    else if(openingTime>=0)OpeningGui();
    else if(page==Page.Briefing)HomeGui();
    else if(page==Page.Map)MapGui();
    else if(page==Page.Hangar)HangarGui();
    else if(page==Page.Playing){if(departure<=0)Hud();}
    else {Dialog();Utilities(false);}
    GUI.enabled=true;
    if(settingsOpen)SettingsGui();
    else if(profilesOpen)ProfilesGui();
    GUI.matrix=old;
  }
}
