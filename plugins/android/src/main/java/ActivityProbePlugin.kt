package com.yujingkun.nekoflow.activityprobe

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import app.tauri.plugin.Invoke
import org.json.JSONArray

@InvokeArg
class UsageSummaryArgs {
    var startMs: Long? = null
    var endMs: Long? = null
}

@TauriPlugin
class ActivityProbePlugin(private val activity: Activity) : Plugin(activity) {
    private val implementation = ActivityProbe(activity)

    @Command
    fun get_capabilities(invoke: Invoke) {
        invoke.resolve(capabilities())
    }

    @Command
    fun request_usage_permission(invoke: Invoke) {
        val openedSettings = implementation.openUsageAccessSettings()
        val result = capabilities()
        result.put("openedSettings", openedSettings)
        invoke.resolve(result)
    }

    @Command
    fun get_usage_summary(invoke: Invoke) {
        val args = invoke.parseArgs(UsageSummaryArgs::class.java)
        val endMs = args.endMs ?: System.currentTimeMillis()
        val startMs = args.startMs ?: (endMs - 24 * 60 * 60 * 1000L)
        val rows = implementation.usageStats(startMs, endMs)
        val apps = JSONArray()
        rows.forEach { row ->
            apps.put(
                JSObject().apply {
                    put("packageName", row.packageName)
                    put("appName", row.appName)
                    put("seconds", row.seconds)
                },
            )
        }
        val result = JSObject().apply {
            put("startMs", startMs)
            put("endMs", endMs)
            put("permissionGranted", implementation.hasUsageAccess())
            put("apps", apps)
            put("totalSeconds", rows.sumOf { it.seconds })
            if (!implementation.hasUsageAccess()) {
                put("message", "请在系统设置中允许 Neko Flow 查看使用情况")
            }
        }
        invoke.resolve(result)
    }

    @Command
    fun request_screen_time_authorization(invoke: Invoke) {
        val result = capabilities()
        result.put("message", "Android 使用 Usage Access。Screen Time / DeviceActivity 仅适用于 iOS")
        invoke.resolve(result)
    }

    @Command
    fun get_device_activity_summary(invoke: Invoke) {
        val args = invoke.parseArgs(UsageSummaryArgs::class.java)
        val endMs = args.endMs ?: System.currentTimeMillis()
        val startMs = args.startMs ?: (endMs - 24 * 60 * 60 * 1000L)
        invoke.resolve(
            JSObject().apply {
                put("startMs", startMs)
                put("endMs", endMs)
                put("totalSeconds", 0)
                put("permissionGranted", false)
                put("apps", JSONArray())
                put("message", "Android 不提供 DeviceActivity。请使用 Usage Access 汇总")
            },
        )
    }

    private fun capabilities(): JSObject {
        val granted = implementation.hasUsageAccess()
        return JSObject().apply {
            put("platform", "android")
            put("canReadAppUsage", granted)
            put("usagePermissionGranted", granted)
            put("canRequestUsagePermission", true)
            put("canReadActiveApp", granted)
            put("canReportPresence", true)
            put("screenTimeAvailable", false)
            put("screenTimeAuthorized", false)
            put("canRequestScreenTimeAuthorization", false)
            put("canReadDeviceActivity", false)
            put("requiresUserAction", !granted)
            if (!granted) put("message", "Android 需要一次使用情况访问授权")
        }
    }
}
