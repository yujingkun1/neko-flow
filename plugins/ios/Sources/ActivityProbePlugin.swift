import SwiftRs
import Tauri
#if os(iOS)
import UIKit
#endif

private func applicationIsActive() -> Bool {
  #if os(iOS)
  return UIApplication.shared.applicationState == .active
  #else
  return true
  #endif
}

private func capabilities() -> [String: Any] {
  let isActive = applicationIsActive()
  return [
    "platform": "ios",
    "canReadAppUsage": false,
    "usagePermissionGranted": false,
    "canRequestUsagePermission": false,
    "canReadActiveApp": isActive,
    "canReportPresence": true,
    "requiresUserAction": true,
    "message": "iOS 需要额外的 Screen Time / DeviceActivity entitlement 才能读取其他应用时长。当前版本保留原生能力桥接和本机在线状态。",
  ]
}

class ActivityProbePlugin: Plugin {
  @objc public func get_capabilities(_ invoke: Invoke) throws {
    invoke.resolve(capabilities())
  }

  @objc public func request_usage_permission(_ invoke: Invoke) throws {
    var result = capabilities()
    result["openedSettings"] = false
    invoke.resolve(result)
  }

  @objc public func get_usage_summary(_ invoke: Invoke) throws {
    let now = Int(Date().timeIntervalSince1970 * 1000)
    invoke.resolve([
      "startMs": now - 86_400_000,
      "endMs": now,
      "totalSeconds": 0,
      "permissionGranted": false,
      "apps": [],
      "message": "iOS 当前使用本机前后台状态和好友在线能力。接入 Screen Time entitlement 后可启用跨应用统计。",
    ])
  }
}

@_cdecl("init_plugin_activity_probe")
func initPlugin() -> Plugin {
  return ActivityProbePlugin()
}
