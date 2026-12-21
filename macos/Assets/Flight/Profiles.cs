using System;
using System.Collections.Generic;
using UnityEngine;

public sealed partial class Sortie {
  // Indices never change. The first pilot keeps the original campaign and preference keys.
  [Serializable] sealed class Profiles {
    public int active;
    public List<string> names=new List<string>{"一号机"};
    public string Name=>names[active];
    public string Key=>active==0?SaveKey:SaveKey+".pilot."+active;
    public string Setting(string key)=>active==0?key:Key+"."+key;
    public static Profiles Read(string raw){
      if(string.IsNullOrEmpty(raw))return new Profiles();
      var book=JsonUtility.FromJson<Profiles>(raw);
      if(book==null||book.names==null||book.names.Count==0)return new Profiles();
      if(book.active<0||book.active>=book.names.Count)book.active=0;
      return book;
    }
    static readonly char[] invalid={'<','>','\r','\n','\t'};
    public bool Available(string name,bool rename){
      if(name.Length<1||name.Length>10||name.IndexOfAny(invalid)>=0)return false;
      for(int i=0;i<names.Count;i++)
        if((!rename||i!=active)&&string.Equals(names[i],name,StringComparison.OrdinalIgnoreCase))return false;
      return true;
    }
  }

  Profiles profiles;
  bool profilesOpen,renaming;
  string pilotInput="";
  int listStart;
  GUIStyle nameStyle;
  const int PilotRows=5;
  void OpenProfiles(){
    chooseMode=false;
    profilesOpen=true;
    renaming=false;
    pilotInput="";
    listStart=profiles.active/PilotRows*PilotRows;
    Input.imeCompositionMode=IMECompositionMode.On;
  }
  void CloseProfiles(){
    profilesOpen=false;
    Input.imeCompositionMode=IMECompositionMode.Auto;
  }
  void StoreProfiles(){
    if(check)return;
    PlayerPrefs.SetString(SaveKey+".pilots",JsonUtility.ToJson(profiles));
    PlayerPrefs.Save();
  }
  void SwitchPilot(int index){
    if(index==profiles.active){CloseProfiles();return;}
    Save();
    int previous=profiles.active;
    profiles.active=index;
    Rules next;
    try{
      next=new Rules(check?(testSaves.TryGetValue(profiles.Key,out var raw)?raw:""):PlayerPrefs.GetString(profiles.Key,""));
    }catch{
      profiles.active=previous;
      throw;
    }
    rules.Dispose();
    rules=next;
    selectedId=menu.checkpoint;
    autoLimit=2048;
    LoadSettings();
    StoreProfiles();
    CloseProfiles();
    Brief();
  }
  void ApplyPilot(){
    string value=pilotInput.Trim();
    if(!profiles.Available(value,renaming))return;
    if(renaming){
      profiles.names[profiles.active]=value;
      StoreProfiles();
      CloseProfiles();
      return;
    }
    profiles.names.Add(value);
    SwitchPilot(profiles.names.Count-1);
  }
  void ProfilesGui(){
    var e=Event.current;
    var bounds=new Rect(526,134,548,632);
    if(e.type==EventType.MouseDown&&!bounds.Contains(e.mousePosition)){
      CloseProfiles();e.Use();return;
    }
    Box(0,0,1600,900,Rgb(0x020910,.55f));
    Box(526,134,548,632,Rgb(0x061a28,.995f));
    EdgeBox(526,134,548,632,Rgb(0x94bbcd,.6f));
    Text(560,154,340,48,"飞行员档案",30,gold,true);
    if(Tab(962,162,80,36,"返回",18,cloud,Color.clear)){CloseProfiles();return;}
    Text(560,207,488,32,"每位飞行员独立保存进度、机库、难度和设置",16,cloud);
    int count=profiles.names.Count;
    for(int j=0;j<PilotRows&&j+listStart<count;j++){
      int index=listStart+j;
      float y=253+j*49;
      bool chosen=index==profiles.active;
      Box(560,y,480,45,chosen?Rgb(0x184151):Rgb(0x102937));
      Text(577,y,51,45,(index+1).ToString("00"),16,chosen?gold:cloud);
      Text(631,y,296,45,profiles.names[index],20,Color.white,true);
      Text(928,y,94,45,chosen?"当前":"切换  ›",17,chosen?gold:cloud,true,TextAnchor.MiddleRight);
      if(Tap(new Rect(560,y,480,45))){SwitchPilot(index);return;}
    }
    if(count>PilotRows){
      if(Button(560,505,103,36,"上一页",false,listStart>0,16))listStart-=PilotRows;
      Text(700,505,200,36,(listStart/PilotRows+1)+" / "+((count+PilotRows-1)/PilotRows),17,cloud,false,TextAnchor.MiddleCenter);
      if(Button(937,505,103,36,"下一页",false,listStart+PilotRows<count,16))listStart+=PilotRows;
    }
    Text(560,551,312,36,renaming?"修改当前呼号":"新建飞行员",21,gold,true);
    if(Tab(852,551,188,36,renaming?"取消改名":"修改当前呼号",16,cloud,Color.clear)){
      renaming=!renaming;
      pilotInput=renaming?profiles.Name:"";
    }
    nameStyle??=new GUIStyle(GUI.skin.textField){font=font,fontSize=21,alignment=TextAnchor.MiddleLeft,padding=new RectOffset(12,12,4,4)};
    pilotInput=GUI.TextField(new Rect(560,597,480,51),pilotInput,10,nameStyle);
    bool valid=profiles.Available(pilotInput.Trim(),renaming);
    Text(560,657,482,30,valid||pilotInput.Length==0?"呼号限 1–10 个字符":"请使用有效且未重复的呼号",16,valid||pilotInput.Length==0?cloud:gold);
    if(Button(560,697,480,47,renaming?"保存呼号":"新建并切换",true,valid))ApplyPilot();
  }
}
