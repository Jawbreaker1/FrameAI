"""Steam Frame ARM64 OpenXR capability probe. No graphics, camera or user poses."""
import ctypes as c
import json
import os
import resource
import sys
import time
from contextlib import ExitStack

# ABI subset from the Khronos OpenXR headers, Linux with 64-bit pointers.
Ptr, I, U, Q, F = c.c_void_p, c.c_int32, c.c_uint32, c.c_uint64, c.c_float
Names = c.POINTER(c.c_char_p)
FLOOR, STAGE, LOCAL = 1000426000, 3, 2
header = [('type', I), ('next', Ptr)]

class Extension(c.Structure):
    _fields_ = header + [('name', c.c_char*128), ('version', U)]

class App(c.Structure):
    _fields_ = [('name', c.c_char*128), ('version', U), ('engine', c.c_char*128),
                ('engineVersion', U), ('apiVersion', Q)]

class InstanceInfo(c.Structure):
    _fields_ = header + [('flags', Q), ('app', App), ('layers', U),
                         ('layerNames', Names), ('extensions', U), ('names', Names)]

class SystemInfo(c.Structure):
    _fields_ = header + [('formFactor', I)]

# XrSystemHandTrackingPropertiesEXT and XrSystemEyeGazeInteractionPropertiesEXT
# have the same layout. Each has a distinct structure type.
class FeatureProperties(c.Structure):
    _fields_ = header + [('supported', U)]

class Properties(c.Structure):
    _fields_ = header + [('system', Q), ('vendor', U), ('name', c.c_char*256),
                         ('graphics', U*3), ('orientation', U), ('position', U)]

class SessionInfo(c.Structure):
    _fields_ = header + [('flags', Q), ('system', Q)]

class SpaceInfo(c.Structure):
    _fields_ = header + [('kind', I), ('pose', F*7)]

class Location(c.Structure):
    _fields_ = header + [('flags', Q), ('pose', F*7)]

def check(code, name):
    if code != 0:
        raise RuntimeError(f'{name} returned {code}')

def probe(cleanup, data, gaze_only=False):
    if c.sizeof(Ptr) != 8 or c.sizeof(Properties) != 304:
        raise RuntimeError('Unexpected ABI')
    xr = c.CDLL('/opt/steamvr/bin/linuxarm64/libopenxr_loader.so')
    def enum(name, *args, kind=I):
        fn = getattr(xr, name)
        count = U()
        check(fn(*args, 0, c.byref(count), None), name)
        if count.value > 4096:
            raise RuntimeError('Unexpected size')
        slots = (kind * count.value)()
        if kind is Extension:
            for e in slots: e.type = 2
        check(fn(*args, count.value, c.byref(count), slots), name)
        return slots[:count.value]

    ext = {e.name.decode() for e in enum('xrEnumerateInstanceExtensionProperties', None, kind=Extension)}
    data['extensionCount'] = len(ext)
    data['spatialExtensions'] = sorted(s for s in ext if any(token in s for token in
        ('floor', 'plane_detection', 'environment_depth', 'scene_', 'spatial_', 'mesh',
         'hand_tracking', 'hand_joints', 'depth_sensor', 'camera_access', 'passthrough')))
    requested = ['XR_MND_headless', 'XR_EXT_local_floor', 'XR_EXT_hand_tracking',
                 'XR_KHR_convert_timespec_time']
    if gaze_only:
        requested = ['XR_EXT_eye_gaze_interaction']
        data['extensionListed'] = requested[0] in ext
        if not data['extensionListed']:
            return
    enabled = [s.encode() for s in requested if s in ext]
    if not gaze_only and 'XR_MND_headless' not in ext:
        raise RuntimeError('No headless session support')
    names = (c.c_char_p * len(enabled))(*enabled)
    info = InstanceInfo(3, None, 0, App(b'FrameAI Room Probe', 1, b'FrameAI', 1, 1<<48),
                        0, None, len(enabled), names)
    instance = Ptr()
    check(xr.xrCreateInstance(c.byref(info), c.byref(instance)), 'xrCreateInstance')
    cleanup.callback(xr.xrDestroyInstance, instance)
    system = Q()
    check(xr.xrGetSystem(instance, c.byref(SystemInfo(4, None, 1)), c.byref(system)), 'xrGetSystem')
    if gaze_only:
        # Do not create a session, actions or spaces. Never query poses.
        eyes = FeatureProperties(1000030000)
        props = Properties(5)
        props.next = c.addressof(eyes)
        check(xr.xrGetSystemProperties(instance,system,c.byref(props)), 'xrGetSystemProperties')
        data['supportsEyeGazeInteraction'] = bool(eyes.supported)
        return
    hands = FeatureProperties(1000051000)
    props = Properties(5)
    if 'XR_EXT_hand_tracking' in ext:
        props.next = c.addressof(hands)
    check(xr.xrGetSystemProperties(instance,system,c.byref(props)), 'xrGetSystemProperties')
    data['handTracking'] = bool(hands.supported)
    data['positionTracking'] = bool(props.position)
    modes = enum('xrEnumerateEnvironmentBlendModes', instance, system, 2)
    data['stereoAlphaBlend'] = 3 in modes
    session = Ptr()
    check(xr.xrCreateSession(instance, c.byref(SessionInfo(8, None, 0, system.value)), c.byref(session)), 'xrCreateSession')
    cleanup.callback(xr.xrDestroySession, session)
    supported = enum('xrEnumerateReferenceSpaces', session)
    spaces = {}
    data['createdSpaces'] = []
    for kind, label in [(LOCAL,'LOCAL'), (STAGE,'STAGE'), (FLOOR,'LOCAL_FLOOR')]:
        if kind not in supported: continue
        spec = SpaceInfo(37, None, kind)
        spec.pose[3] = 1.0  # identity rotation, x y z w
        space = Ptr()
        check(xr.xrCreateReferenceSpace(session,c.byref(spec),c.byref(space)), 'xrCreateReferenceSpace '+label)
        cleanup.callback(xr.xrDestroySpace, space)
        spaces[kind] = space
        data['createdSpaces'].append(label)
    if STAGE in spaces:
        bounds = (F*2)()
        data['stageBoundsAvailable'] = xr.xrGetReferenceSpaceBoundsRect(session,STAGE,c.byref(bounds))==0 and min(bounds)>0
    if FLOOR in spaces and STAGE in spaces and 'XR_KHR_convert_timespec_time' in ext:
        # Compare floor origins only. No VIEW, hand, eye or controller locations.
        fn = Ptr()
        check(xr.xrGetInstanceProcAddr(instance,b'xrConvertTimespecTimeToTimeKHR',c.byref(fn)),'xrGetInstanceProcAddr')
        convert = c.CFUNCTYPE(I,Ptr,Ptr,Ptr)(fn.value)
        heights = []
        for _ in range(10):
            stamp = (c.c_long*2)(*divmod(time.clock_gettime_ns(time.CLOCK_MONOTONIC),10**9))
            now = c.c_int64()
            check(convert(instance,c.byref(stamp),c.byref(now)), 'xrConvertTimespecTimeToTimeKHR')
            loc = Location(42)
            check(xr.xrLocateSpace(spaces[FLOOR],spaces[STAGE],now,c.byref(loc)), 'xrLocateSpace')
            if loc.flags & 2:
                heights.append(abs(loc.pose[5])*1000)
            time.sleep(.05)
        data['validFloorToStageSamples'] = len(heights)
        data['maxFloorOriginDifferenceMm'] = round(max(heights),2) if heights else None

if __name__ == '__main__':
    resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    os.environ.setdefault('DISPLAY', ':0')
    results = {}
    try:
        with ExitStack() as cleanup:
            probe(cleanup, results, '--gaze-support' in sys.argv[1:])
    except (OSError, RuntimeError) as error:
        results['error'] = str(error)[:160]
    print(json.dumps(results), flush=True)
    sys.exit(1 if 'error' in results else 0)
