using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

public sealed partial class Sortie {
  bool settingsOpen,leftBomb;
  int quality,shakeMode,musicLevel,effectsLevel,radioLevel;
  float shakeGain=1;
  static readonly string[] qualityNames={"自动","原生","高画质","均衡","流畅"};
  static readonly string[] bombSides={"右下","左下"};
  static readonly string[] shakeNames={"正常","减弱","关闭"};
  static readonly string[] volumes={"0%","20%","40%","60%","80%","100%"};
  static readonly float[] scales={1,1,1.25f,.75f,.55f};
  int autoLimit=2048,qualityWidth;
  float pressure;

  void LoadSettings(){
    quality=check?1:Mathf.Clamp(PlayerPrefs.GetInt(profiles.Setting("quality"),1),0,4);
    leftBomb=!check&&PlayerPrefs.GetInt(profiles.Setting("leftBomb"),0)!=0;
    shakeMode=check?0:Mathf.Clamp(PlayerPrefs.GetInt(profiles.Setting("shake"),0),0,2);
    music=check||PlayerPrefs.GetInt(profiles.Setting("music"),1)!=0;
    musicLevel=check?5:Mathf.Clamp(PlayerPrefs.GetInt(profiles.Setting("musicLevel"),5),1,5);
    effectsLevel=check?4:Mathf.Clamp(PlayerPrefs.GetInt(profiles.Setting("effectsLevel"),4),0,5);
    radioLevel=check?4:Mathf.Clamp(PlayerPrefs.GetInt(profiles.Setting("radioLevel"),4),0,5);
    ApplyQuality();
    ApplyLevels();
  }
  void SaveSettings(){
    if(check)return;
    PlayerPrefs.SetInt(profiles.Setting("quality"),quality);
    PlayerPrefs.SetInt(profiles.Setting("leftBomb"),leftBomb?1:0);
    PlayerPrefs.SetInt(profiles.Setting("shake"),shakeMode);
    PlayerPrefs.SetInt(profiles.Setting("music"),music?1:0);
    PlayerPrefs.SetInt(profiles.Setting("musicLevel"),musicLevel);
    PlayerPrefs.SetInt(profiles.Setting("effectsLevel"),effectsLevel);
    PlayerPrefs.SetInt(profiles.Setting("radioLevel"),radioLevel);
    PlayerPrefs.Save();
  }
  void ApplyLevels(){
    shakeGain=shakeMode==0?1:shakeMode==1?.33f:0;
    if(!music)StopTrack();
    sound.Levels(music?musicLevel*.2f:0,effectsLevel*.2f);
    sound.Music(music);
  }
  void ToggleMusic(){
    music=!music;
    ApplyLevels();
    SaveSettings();
  }
  void ApplyQuality(){
    pressure=0;
    qualityWidth=Mathf.Max(1,Screen.width);
    if(GraphicsSettings.currentRenderPipeline is UniversalRenderPipelineAsset pipeline)
      pipeline.renderScale=quality==0?Mathf.Min(1,(float)autoLimit/qualityWidth):scales[quality];
  }
  void LateUpdate(){
    if(quality!=0)return;
    bool menuPage=page==Page.Briefing||page==Page.Map||page==Page.Hangar;
    if(qualityWidth!=Screen.width||(menuPage&&autoLimit!=2048)){
      autoLimit=2048;
      ApplyQuality();
    }
    if(page!=Page.Playing||autoLimit==1280)return;
    float threshold=autoLimit>1440?.026f:.032f;
    pressure=Mathf.Max(0,pressure+Mathf.Min(.012f,Time.unscaledDeltaTime-threshold));
    if(pressure<.28f)return;
    autoLimit=autoLimit>1440?1440:1280;
    ApplyQuality();
  }
  static readonly string[] titles={"画面质量","投弹位置","镜头震动","音乐音量","战斗音效","无线电音量"};
  static readonly string[][] choices={qualityNames,bombSides,shakeNames,volumes,volumes,volumes};
  int CurrentSetting(int i)=>i==0?quality:i==1?(leftBomb?1:0):i==2?shakeMode:i==3?(music?musicLevel:0):i==4?effectsLevel:radioLevel;
  void SelectSetting(int row,int value){
    switch(row){
      case 0:quality=value;autoLimit=2048;ApplyQuality();break;
      case 1:leftBomb=value==1;break;
      case 2:shakeMode=value;break;
      case 3:music=value>0;if(music)musicLevel=value;break;
      case 4:effectsLevel=value;break;
      case 5:radioLevel=value;break;
    }
    ApplyLevels();
    SaveSettings();
  }
  static readonly string[] switches={"开启","关闭"};
  void Sliders(float x,float y){
    for(int i=0;i<3;i++){
      float k=x+(i==1?7:19);
      Box(x,y+9*i,26,2,gold);
      Box(k-2,y+9*i-2,5,6,gold);
    }
  }
  bool SettingsButton(){
    var rect=new Rect(1376,36,113,51);
    bool hover=rect.Contains(Event.current.mousePosition)&&GUI.enabled;
    Box(rect.x,rect.y,rect.width,rect.height,Rgb(hover?0x1d3b4a:0x061a28,.94f));
    EdgeBox(rect.x,rect.y,rect.width,rect.height,hover?gold:Rgb(0x91acba,.6f));
    Sliders(1392,52);
    Text(1429,36,52,51,"设置",19,Rgb(0xffe2a0),true);
    return Tap(rect);
  }

  void Section(float y,string title){
    Text(462,y,128,38,title,19,gold,true);
    Box(565,y+19,572,1,Rgb(0x90b2c0,.28f));
  }

  void SettingRow(float y,int row){
    bool toggle=row<0;
    var list=toggle?switches:choices[row];
    int active=toggle?(music?0:1):CurrentSetting(row);
    Text(462,y,168,42,toggle?"背景音乐":titles[row],19,Color.white,true);
    float w=478f/list.Length;
    for(int j=0;j<list.Length;j++){
      float x=662+j*w;
      bool on=j==active;
      if(Tab(x,y,w-3,42,list[j],17,on?ink:cloud,on?gold:Rgb(0x183547))){
        if(toggle){if(!on)ToggleMusic();}
        else SelectSetting(row,j);
      }
    }
  }
  void SettingsGui(){
    var bounds=new Rect(420,73,760,754);
    var e=Event.current;
    if(e.type==EventType.MouseDown&&!bounds.Contains(e.mousePosition)){
      CloseSettings();e.Use();return;
    }
    Box(0,0,1600,900,Rgb(0x020910,.66f));
    Box(bounds.x,bounds.y,bounds.width,bounds.height,Rgb(0x061a28,.992f));
    EdgeBox(bounds.x,bounds.y,bounds.width,bounds.height,Rgb(0x8eafbc,.68f));
    Box(420,73,760,3,gold);
    Box(421,76,758,77,Rgb(0x102c3c));
    Sliders(462,104);
    Text(505,88,170,51,"设置",30,Rgb(0xffedcd),true);
    Text(708,90,429,48,"飞行员  ·  "+profiles.Name,18,cloud,true,TextAnchor.MiddleRight);

    Section(157,"飞行设置");
    SettingRow(195,0);
    SettingRow(241,1);
    SettingRow(287,2);
    Text(462,333,680,32,"鼠标或方向键移动，左键或空格投弹，Esc 暂停。击落黄环引导机可打断攻击。",16,cloud);
    Section(371,"声音设置");
    SettingRow(409,-1);
    SettingRow(455,3);
    SettingRow(501,4);
    SettingRow(547,5);

    Section(608,"关于游戏");
    Text(462,649,424,36,"鹰翼突袭   v"+Application.version,21,Color.white,true);
    Text(462,687,448,28,releaseMessage,17,releasePage==null?cloud:gold);
    bool busy=releaseRequest!=null;
    if(Button(940,657,197,51,busy?"检查中…":releasePage!=null?"前往发布页":"检查更新",false,!busy,19)){
      if(releasePage!=null)Application.OpenURL(releasePage);
      else CheckRelease();
    }
    Text(462,744,420,52,"设置自动保存至当前飞行员档案",16,cloud);
    if(Button(940,743,197,53,"完成",true))CloseSettings();
  }
}
