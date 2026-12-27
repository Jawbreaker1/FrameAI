// Short, visible test only. Floor marker plus a head-relative reference.
// No media or input actions. HMD poses stay local and are never logged.
#include <openvr.h>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <thread>
#include <unistd.h>
#include <csignal>
#include <vector>

using Clock = std::chrono::steady_clock;
static volatile std::sig_atomic_t stop = 0;
static void finish(int) { stop = 1; }

static bool pad(float x, float y, float scale) {
    auto oval = [&](float cx, float cy, float w, float h) {
        float a = (x-cx)/(scale*w), b = (y-cy)/(scale*h);
        return a*a+b*b <= 1;
    };
    float side = x < 0 ? -1 : 1;
    return oval(.62f*side,-.21f,.171f,.249f) || oval(.23f*side,-.55f,.178f,.264f) ||
           oval(0,.27f,.41f,.369f) || oval(.286f*side,.49f,.31f,.247f);
}

static bool upload(vr::IVROverlay& api, vr::VROverlayHandle_t h, bool floor) {
    constexpr int n = 256;
    std::vector<unsigned char> data(4*n*n);
    for (int j=0; j<n; ++j) for (int i=0; i<n; ++i) {
        float x = 2.f*(i+.5f)/n-1.f, y = 2.f*(j+.5f)/n-1.f;
        if (!pad(x,y,1.21f)) continue;
        auto p = &data[4*(j*n+i)];
        bool inner = pad(x,y,1);
        p[0]=p[2]=inner ? 255 : 25;
        p[1]=inner ? (floor ? 74 : 255) : 14;
        p[3]=inner ? 235 : 210;
    }
    return !api.SetOverlayRaw(h,data.data(),n,n,4);
}

static int run(vr::IVRSystem& sys, vr::IVROverlay& api) {
    struct Marker {
        vr::IVROverlay& api;
        vr::VROverlayHandle_t h = vr::k_ulOverlayHandleInvalid;
        ~Marker() {
            if (h != vr::k_ulOverlayHandleInvalid) {
                api.HideOverlay(h);
                std::printf("destroy=%d\n",api.DestroyOverlay(h));
            }
        }
        bool create(bool floor) {
            char key[96];
            std::snprintf(key,sizeof key,"local.frameai.paw.%d.%d",int(getpid()),int(floor));
            return !api.CreateOverlay(key,"FrameAI paw test",&h) &&
                   !api.SetOverlayWidthInMeters(h,floor ? .43f : .092f) && upload(api,h,floor);
        }
    };
    Marker ground{api}, ref{api};
    if (!ground.create(true) || !ref.create(false)) return 2;
    const auto hmd = vr::k_unTrackedDeviceIndex_Hmd;
    vr::HmdMatrix34_t label = {{{1,0,0,.49f},{0,1,0,-.36f},{0,0,1,-1.55f}}};
    if (api.SetOverlayTransformTrackedDeviceRelative(ref.h,hmd,&label) || api.ShowOverlay(ref.h)) return 3;
    auto start = Clock::now();
    int next = 0, last = -1;
    float ax = 0, az = 0;
    bool anchored = false;
    while (!stop) {
        int seconds = int(std::chrono::duration<double>(Clock::now()-start).count());
        if (seconds >= 180) break;
        vr::VREvent_t event;
        while (sys.PollNextEvent(&event,sizeof event)) {
            if (event.eventType==vr::VREvent_Quit) { sys.AcknowledgeQuit_Exiting(); return 0; }
            if (event.eventType==vr::VREvent_ChaperoneUniverseHasChanged ||
                event.eventType==vr::VREvent_ChaperoneDataHasChanged) {
                api.HideOverlay(ground.h);
                anchored = false;
            }
        }
        vr::TrackedDevicePose_t pose{};
        sys.GetDeviceToAbsoluteTrackingPose(vr::TrackingUniverseStanding,0,&pose,1);
        auto& m = pose.mDeviceToAbsoluteTracking.m;
        float x=m[0][3], z=m[2][3], fx=-m[0][2], fz=-m[2][2];
        float norm=std::hypot(fx,fz);
        bool valid=pose.bDeviceIsConnected && pose.bPoseIsValid &&
                   pose.eTrackingResult==vr::TrackingResult_Running_OK &&
                   std::isfinite(x) && std::isfinite(z) && std::isfinite(norm);
        if (!valid && anchored) { api.HideOverlay(ground.h); anchored=false; }
        if (valid && norm>.24f && (!anchored || std::hypot(x-ax,z-az)>.75f)) {
            fx/=norm; fz/=norm;
            vr::HmdMatrix34_t floor = {{{-fz,fx,0,x+1.15f*fx},{0,0,1,.018f},{fx,fz,0,z+1.15f*fz}}};
            if (api.SetOverlayTransformAbsolute(ground.h,vr::TrackingUniverseStanding,&floor) ||
                (!anchored && api.ShowOverlay(ground.h))) return 4;
            anchored=true; ax=x; az=z;
        }
        bool a=api.IsOverlayVisible(ground.h), b=api.IsOverlayVisible(ref.h);
        int state=valid*4+a*2+b;
        if (state!=last || seconds>=next) {
            std::printf("t=%d tracking=%d floor=%d ref=%d\n",seconds,valid,a,b);
            next=seconds+15; last=state;
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(80));
    }
    return 0;
}

int main() {
    std::setvbuf(stdout,nullptr,_IOLBF,0);
    for (auto sig : {SIGINT,SIGTERM,SIGHUP}) std::signal(sig,finish);
    vr::EVRInitError err;
    auto sys=vr::VR_Init(&err,vr::VRApplication_Overlay);
    if (err || !sys) { std::printf("init=%d\n",err); return 1; }
    auto api=vr::VROverlay();
    int code=api ? run(*sys,*api) : 5;
    vr::VR_Shutdown();
    std::printf("ended=%d\n",code);
    return code;
}
