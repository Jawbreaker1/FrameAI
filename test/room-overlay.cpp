// Capability check only. No scene, ShowOverlay, device poses, inputs or media.
#include <openvr.h>
#include <openxr/openxr.h>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <unistd.h>
#include <vector>

static bool extensions() {
    uint32_t count = 0;
    if (xrEnumerateInstanceExtensionProperties(nullptr, 0, &count, nullptr) != XR_SUCCESS) return false;
    std::vector<XrExtensionProperties> exts(count, {XR_TYPE_EXTENSION_PROPERTIES});
    if (xrEnumerateInstanceExtensionProperties(nullptr, count, &count, exts.data()) != XR_SUCCESS) return false;
    for (auto name : {"XR_EXTX_overlay", "XR_MSFT_unbounded_reference_space"}) {
        bool supported = false;
        for (auto &e : exts) supported |= !std::strcmp(e.extensionName, name);
        std::printf("%s=%d\n", name, supported);
    }
    return true;
}

static bool check(vr::IVROverlay &api, int kind) {
    char key[96];
    std::snprintf(key, sizeof key, "local.frameai.hidden.%d.%d", int(getpid()), kind);
    vr::VROverlayHandle_t h = vr::k_ulOverlayHandleInvalid;
    auto create = api.CreateOverlay(key, "FrameAI hidden compatibility test", &h);
    std::printf("%s create=%d ", kind == 0 ? "stereo" : kind == 1 ? "left" : "right", create);
    if (create) { std::puts(""); return false; }
    const auto standing = vr::TrackingUniverseStanding;
    vr::HmdMatrix34_t t = {{{1,0,0,.25f}, {0,1,0,.28f}, {0,0,1,-1.2f}}};
    bool ok;
    if (kind == 0) {
        const auto flag = vr::VROverlayFlags_SideBySide_Parallel;
        auto size = api.SetOverlayWidthInMeters(h, .68f);
        auto place = api.SetOverlayTransformAbsolute(h, standing, &t);
        auto set = api.SetOverlayFlag(h, flag, true);
        bool stereo = false;
        vr::HmdMatrix34_t got{};
        auto origin = vr::TrackingUniverseSeated;
        bool placed = !api.GetOverlayTransformAbsolute(h, &origin, &got) && origin == standing;
        for (int i = 0; i < 3; ++i) placed &= std::abs(got.m[i][3] - t.m[i][3]) < .001f;
        bool enabled = !api.GetOverlayFlag(h, flag, &stereo) && stereo;
        std::printf("size=%d absolute=%d flag=%d originOK=%d stereoOK=%d ", size, place, set, placed, enabled);
        ok = !size && !place && !set && placed && enabled;
    } else {
        vr::VROverlayProjection_t p = {-1,1,-1,1};
        auto eye = kind == 1 ? vr::Eye_Left : vr::Eye_Right;
        auto result = api.SetOverlayTransformProjection(h, standing, &t, &p, eye);
        std::printf("project=%d ", result);
        ok = !result;
    }
    unsigned char blank[8 * 4 * 4] = {};
    auto upload = api.SetOverlayRaw(h, blank, 8, 4, 4);
    bool visible = api.IsOverlayVisible(h);
    auto close = api.DestroyOverlay(h);
    std::printf("transparent=%d visible=%d destroyed=%d\n", upload, visible, close);
    return ok && !upload && !visible && !close;
}

int main() {
    bool ok = extensions();
    if (!ok) std::puts("OpenXR extension query failed");
    vr::EVRInitError err;
    auto sys = vr::VR_Init(&err, vr::VRApplication_Overlay);
    std::printf("overlay init=%d\n", err);
    if (err || !sys) return 1;
    // Query only interface availability. Never request an eye action.
    std::printf("header=%s IVRInput_012=%d\n", vr::IVROverlay_Version,
                vr::VR_IsInterfaceVersionValid("IVRInput_012"));
    auto api = vr::VROverlay();
    if (api) {
        for (int i = 0; i < 3; ++i) ok &= check(*api, i);
    } else ok = false;
    vr::VR_Shutdown();
    return ok ? 0 : 1;
}
