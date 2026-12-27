// Scope the SteamVR preference to this app and to the life of its OpenXR process.
// Independent helper so the preference can be removed even if the renderer crashes.
#include <openvr.h>
#include <cstdio>
#include <cstring>
#include <csignal>
#include <unistd.h>
int main(){
 signal(SIGPIPE,SIG_IGN);
 signal(SIGTERM,SIG_IGN);
 signal(SIGINT,SIG_IGN);
 vr::EVRInitError err;
 vr::VR_Init(&err,vr::VRApplication_Utility);
 if(err!=vr::VRInitError_None)return 1;
 auto s=vr::VRSettings();
 if(!s){vr::VR_Shutdown();return 2;}
 auto key=vr::k_pch_SteamVR_PreferredRefreshRate;
 auto app="system.generated.openxr.frameai companion.dog";
 vr::EVRSettingsError e;
 s->GetFloat(app,key,&e);
 bool own=false;
 if(e==vr::VRSettingsError_UnsetSettingHasNoDefault){
  s->SetFloat(app,key,120,&e);
  own=e==vr::VRSettingsError_None;
 }
 // Stdin closes when the renderer exits. Never replace a user-selected rate.
 vr::VR_Shutdown();
 putchar(own?'1':'0');fflush(stdout);
 if(!own)return 0;
 char unused;
 while(read(0,&unused,1)>0){}
 vr::VR_Init(&err,vr::VRApplication_Utility);
 if(err!=vr::VRInitError_None)return 3;
 s=vr::VRSettings();
 if(s&&s->GetFloat(app,key,&e)==120.f&&e==vr::VRSettingsError_None)
  s->RemoveKeyInSection(app,key,&e);
 vr::VR_Shutdown();
 return e==vr::VRSettingsError_None?0:4;
}
