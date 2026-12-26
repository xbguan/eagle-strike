using System;
using System.Runtime.InteropServices;
using UnityEngine;

public sealed partial class Sortie {
  // Matches the native bridge. Sparkle owns the download, verification and restart.
  enum UpdateState { Idle, Checking, Available, Current, Failed, Installing }
  const string UpdateLibrary="@executable_path/../PlugIns/libEagleUpdate.dylib";
  [DllImport(UpdateLibrary)] static extern void EagleUpdateCheck();
  [DllImport(UpdateLibrary)] static extern void EagleUpdateInstall();
  [DllImport(UpdateLibrary)] static extern int EagleUpdateState();
  [DllImport(UpdateLibrary)] static extern IntPtr EagleUpdateVersion();

  UpdateState updateState;
  bool checkedOnLaunch;
  float nextReleasePoll;
  const string UpdateHint="可在游戏内下载并安装更新";
  string releaseMessage=UpdateHint;
  bool UpdateBusy=>updateState==UpdateState.Checking||updateState==UpdateState.Installing;
  bool UpdateReady=>updateState==UpdateState.Available;
  string UpdateButton=>UpdateReady?"下载并安装":updateState==UpdateState.Checking?"检查中…":
    updateState==UpdateState.Installing?"正在更新…":updateState==UpdateState.Failed?"重新检查":"检查更新";

  void CloseSettings(){
    settingsOpen=false;
  }

  void ApplyUpdateState(UpdateState state,string version=null){
    if(state==UpdateState.Available){
      if(!Version.TryParse(version,out var latest)||latest.Build<0||latest.Revision>=0||
         latest.ToString()!=version||!Version.TryParse(Application.version,out var local))
        state=UpdateState.Failed;
      else if(latest<=local)state=UpdateState.Current;
    }
    switch(state){
      case UpdateState.Idle:releaseMessage=UpdateHint;break;
      case UpdateState.Checking:releaseMessage="正在检查更新…";break;
      case UpdateState.Available:releaseMessage="发现新版本  v"+version;break;
      case UpdateState.Current:releaseMessage="当前已是最新版本";break;
      case UpdateState.Installing:releaseMessage="请在更新窗口中确认，安装后将重新启动";break;
      default:state=UpdateState.Failed;releaseMessage="更新未完成，请检查网络后重试";break;
    }
    updateState=state;
  }

  void CheckRelease(){
    if(UpdateBusy)return;
    checkedOnLaunch=true;
    if(Application.isEditor){ApplyUpdateState(UpdateState.Failed);return;}
    try{
      if(UpdateReady){
        if(!settingsOpen||page!=Page.Briefing)return;
        if(!check)Save();
        ApplyUpdateState(UpdateState.Installing);
        EagleUpdateInstall();
      }else{
        ApplyUpdateState(UpdateState.Checking);
        EagleUpdateCheck();
      }
      nextReleasePoll=0;
    }catch(Exception e) when(e is DllNotFoundException||e is EntryPointNotFoundException){
      ApplyUpdateState(UpdateState.Failed);
    }
  }

  void PollRelease(){
    if(!checkedOnLaunch&&!check&&!Application.isEditor)CheckRelease();
    if(!UpdateBusy||Time.unscaledTime<nextReleasePoll)return;
    nextReleasePoll=Time.unscaledTime+.2f;
    var state=(UpdateState)EagleUpdateState();
    if(state!=updateState)
      ApplyUpdateState(state,state==UpdateState.Available?Marshal.PtrToStringAnsi(EagleUpdateVersion()):null);
  }
}
