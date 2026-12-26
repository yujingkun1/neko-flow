package com.yujingkun.nekoflow.activityprobe

import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Process
import android.provider.Settings

class ActivityProbe(private val context: Context) {
    fun hasUsageAccess(): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName,
            )
        } else {
            @Suppress("DEPRECATION")
            appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName,
            )
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    fun openUsageAccessSettings(): Boolean {
        return runCatching {
            context.startActivity(
                Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
            true
        }.getOrDefault(false)

    }

    fun usageStats(startMs: Long, endMs: Long): List<UsageRow> {
        if (!hasUsageAccess()) return emptyList()
        val manager = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return emptyList()
        return manager.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, startMs, endMs)
            .orEmpty()
            .asSequence()
            .filter { it.totalTimeInForeground > 0 && it.packageName != context.packageName }
            .map { stat ->
                val appName = runCatching {
                    val info = context.packageManager.getApplicationInfo(stat.packageName, 0)
                    context.packageManager.getApplicationLabel(info).toString()
                }.getOrDefault(stat.packageName)
                UsageRow(stat.packageName, appName, stat.totalTimeInForeground / 1000L)
            }
            .filter { it.seconds > 0 }
            .sortedByDescending { it.seconds }
            .take(24)
            .toList()
    }
}

data class UsageRow(
    val packageName: String,
    val appName: String,
    val seconds: Long,
)
