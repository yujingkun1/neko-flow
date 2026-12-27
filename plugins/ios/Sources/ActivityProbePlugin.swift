import Foundation
import SwiftRs
import Tauri
#if os(iOS)
import UIKit
#endif
#if canImport(FamilyControls)
import FamilyControls
#endif
#if canImport(DeviceActivity)
import DeviceActivity
#endif

private func applicationIsActive() -> Bool {
  #if os(iOS)
  return UIApplication.shared.applicationState == .active
  #else
  return true
  #endif
}

private func screenTimeFrameworkAvailable() -> Bool {
  #if canImport(FamilyControls)
  if #available(iOS 15.0, *) {
    return true
  }
  #endif
  return false
}

private func screenTimeAuthorizationGranted() -> Bool {
  #if canImport(FamilyControls)
  if #available(iOS 15.0, *) {
    return AuthorizationCenter.shared.authorizationStatus == .approved
  }
  #endif
  return false
}

private func capabilities() -> [String: Any] {
  let isActive = applicationIsActive()
  let frameworkAvailable = screenTimeFrameworkAvailable()
  let authorized = screenTimeAuthorizationGranted()
  return [
    "platform": "ios",
    "canReadAppUsage": false,
    "usagePermissionGranted": false,
    "canRequestUsagePermission": false,
    "canReadActiveApp": isActive,
    "canReportPresence": true,
    "screenTimeAvailable": frameworkAvailable,
    "screenTimeAuthorized": authorized,
    "canRequestScreenTimeAuthorization": frameworkAvailable && !authorized,
    "canReadDeviceActivity": false,
    "requiresUserAction": frameworkAvailable && !authorized,
    "message": frameworkAvailable
      ? (authorized
        ? "Screen Time 已授权，但还需要 DeviceActivityReport extension 才能读取跨应用时长。"
        : "iOS 需要一次 Screen Time 授权，之后还需要 DeviceActivityReport extension。")
      : "iOS 需要 FamilyControls entitlement 才能请求 Screen Time 授权。当前仅提供本机前后台状态。",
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

  @objc public func request_screen_time_authorization(_ invoke: Invoke) throws {
    #if canImport(FamilyControls)
    if #available(iOS 15.0, *) {
      Task {
        do {
          try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
          invoke.resolve(capabilities())
        } catch {
          var result = capabilities()
          result["message"] = "Screen Time 授权被拒绝或不可用: \(error.localizedDescription)"
          result["requiresUserAction"] = true
          invoke.resolve(result)
        }
      }
      return
    }
    #endif
    var result = capabilities()
    result["message"] = "当前 iOS 版本不支持 FamilyControls 授权桥接"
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

  @objc public func get_device_activity_summary(_ invoke: Invoke) throws {
    let now = Int(Date().timeIntervalSince1970 * 1000)
    invoke.resolve([
      "startMs": now - 86_400_000,
      "endMs": now,
      "totalSeconds": 0,
      "permissionGranted": screenTimeAuthorizationGranted(),
      "apps": [],
      "message": "DeviceActivity 需要单独的报告 extension、App Group 和 Screen Time entitlement。当前桥接不会伪造跨应用数据。",
    ])
  }
}

@_cdecl("init_plugin_activity_probe")
func initPlugin() -> Plugin {
  return ActivityProbePlugin()
}
