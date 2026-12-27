import QtQuick
import QtQuick.Window
import QtWebEngine

Window {
    id: root
    width: 1000
    height: 900
    visible: true
    title: "FrameAI"
    // The launcher replaces both literals before the page is opened.
    readonly property string origin: "http://127.0.0.1:8765"
    readonly property bool testOnly: false
    WebEngineProfile {
        id: temporary
        offTheRecord: true
    }
    WebEngineView {
        anchors.fill: parent
        profile: temporary
        url: root.origin + (root.testOnly ? "/test" : "/")
        audioMuted: root.testOnly
        settings.playbackRequiresUserGesture: !root.testOnly
        onNavigationRequested: function(request) {
            if (!request.url.toString().startsWith(root.origin + "/")) request.reject()
        }
        onFeaturePermissionRequested: function(securityOrigin,feature) {
            const same = securityOrigin.toString().replace(/\/$/, "") === root.origin
            grantFeaturePermission(securityOrigin,feature,
                !root.testOnly && same && feature === WebEngineView.MediaAudioCapture)
        }
    }
}
