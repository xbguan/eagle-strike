using System;
using UnityEngine;
using UnityEngine.Networking;

public sealed partial class Sortie {
  const string ReleaseRoot="https://pub-1e1f545f77e94eeb85f73105f3c895ca.r2.dev/";
  [Serializable] sealed class ReleaseInfo {
    public string version="";
    public bool hasReleasePage=false;
  }
  UnityWebRequest releaseRequest;
  string releasePage;
  const string UpdateHint="手动检查正式发布的版本";
  string releaseMessage=UpdateHint;

  void CloseSettings(){
    settingsOpen=false;
    if(releaseRequest!=null){
      releaseRequest.Abort();
      releaseRequest.Dispose();
      releaseRequest=null;
    }
    releasePage=null;
    releaseMessage=UpdateHint;
  }

  void CheckRelease(){
    if(releaseRequest!=null)return;
    releasePage=null;
    releaseMessage="正在检查更新…";
    releaseRequest=UnityWebRequest.Get(ReleaseRoot+"latest.json");
    releaseRequest.SetRequestHeader("Accept","application/json");
    releaseRequest.SetRequestHeader("Cache-Control","no-cache");
    releaseRequest.timeout=10;
    releaseRequest.redirectLimit=0;
    releaseRequest.SendWebRequest();
  }

  void PollRelease(){
    if(releaseRequest==null||!releaseRequest.isDone)return;
    using(var request=releaseRequest){
      releaseRequest=null;
      long status=request.responseCode;
      if(status==200&&request.result!=UnityWebRequest.Result.Success)status=0;
      ReadRelease(status,status==200?request.downloadHandler.text:null);
    }
  }

  void ReadRelease(long status,string body){
    releasePage=null;
    if(status==404){releaseMessage="未找到版本清单";return;}
    if(status==403||status==429){releaseMessage="检查受限，请稍后再试";return;}
    if(status!=200){releaseMessage="无法连接更新服务，请稍后重试";return;}
    releaseMessage="无法识别版本信息";
    ReleaseInfo release;
    try{release=JsonUtility.FromJson<ReleaseInfo>(body);}
    catch(ArgumentException){return;}
    if(release==null||!Version.TryParse(release.version,out var latest)||
       latest.Build<0||latest.Revision>=0||latest.ToString()!=release.version||
       !Version.TryParse(Application.version,out var local))return;
    if(latest<=local){releaseMessage="当前已是最新版本";return;}
    releaseMessage="发现新版本  v"+latest;
    if(release.hasReleasePage)releasePage=ReleaseRoot+"releases/"+latest+"/index.html";
    else releaseMessage+="  ·  下载暂未开放";
  }
}
