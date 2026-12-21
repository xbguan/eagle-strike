using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

public sealed partial class Sortie {
  bool settingsOpen,leftBomb;
  int quality,shakeMode,musicLevel,effectsLevel;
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
  int dropdown=-1;
  static readonly string[] titles={"画面质量","投弹位置","镜头震动","背景音乐","战斗音效"};
  static readonly string[][] choices={qualityNames,bombSides,shakeNames,volumes,volumes};
  int CurrentSetting(int i)=>i==0?quality:i==1?(leftBomb?1:0):i==2?shakeMode:i==3?(music?musicLevel:0):effectsLevel;
  void SelectSetting(int row,int value){
    switch(row){
      case 0:quality=value;autoLimit=2048;ApplyQuality();break;
      case 1:leftBomb=value==1;break;
      case 2:shakeMode=value;break;
      case 3:music=value>0;if(music)musicLevel=value;break;
      case 4:effectsLevel=value;break;
    }
    ApplyLevels();
    SaveSettings();
    dropdown=-1;
  }
  void SettingsGui(){
    var bounds=new Rect(1112,108,440,593);
    var e=Event.current;
    if(e.type==EventType.MouseDown&&!bounds.Contains(e.mousePosition)){
      dropdown=-1;settingsOpen=false;e.Use();return;
    }
    Box(1112,108,440,593,Rgb(0x061a28,.996f));
    EdgeBox(1112,108,440,593,Rgb(0x9fbdca,.48f));
    Text(1144,134,376,41,"飞行设置",27,Rgb(0xffe6b7),true);
    int open=dropdown;
    for(int i=0;i<5;i++){
      float y=190+i*66;
      Box(1144,y,376,1,Rgb(0xc6d4dd,.20f));
      Text(1144,y,130,66,titles[i],20,Color.white,true);
      float w=i==0?218:101;
      var r=new Rect(1520-w,y+12,w,42);
      Box(r.x,r.y,w,42,Rgb(0x183347));
      EdgeBox(r.x,r.y,w,42,Rgb(0xf3cf8d,.5f));
      Text(r.x+14,r.y,w-30,42,choices[i][CurrentSetting(i)],19,Rgb(0xffc967));
      Text(1498,r.y,20,42,"⌄",17,gold);
      if(open<0&&Tap(r))dropdown=i;
    }
    Text(1144,532,383,62,"鼠标或方向键移动，左键或空格投弹。\nEsc 暂停，击落黄环引导机可打断攻击。",17,cloud);
    if(Tab(1144,615,376,59,"完成",21,ink,Rgb(0xffc967),open<0))settingsOpen=false;
    if(open<0)return;
    var list=choices[open];
    float top=202+66*open+(open>=3?-42*list.Length:42);
    var area=new Rect(1302,top,218,42*list.Length);
    Box(area.x,area.y,area.width,area.height,ink);
    for(int j=0;j<list.Length;j++){
      int value=open>=3?list.Length-1-j:j;
      bool active=CurrentSetting(open)==value;
      if(Tab(1302,top+42*j,218,42,list[value],19,active?ink:cloud,active?gold:Color.clear))SelectSetting(open,value);
    }
    EdgeBox(area.x,area.y,area.width,area.height,gold);
    if(e.type==EventType.MouseDown&&!area.Contains(e.mousePosition)){dropdown=-1;e.Use();}
  }
}
