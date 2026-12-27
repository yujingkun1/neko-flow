import { invoke } from '@tauri-apps/api/core'

export interface MobileCapabilities {
  platform: string;
  canReadAppUsage: boolean;
  usagePermissionGranted: boolean;
  canRequestUsagePermission: boolean;
  canReadActiveApp: boolean;
  canReportPresence: boolean;
  screenTimeAvailable: boolean;
  screenTimeAuthorized: boolean;
  canRequestScreenTimeAuthorization: boolean;
  canReadDeviceActivity: boolean;
  requiresUserAction: boolean;
  message?: string;
}

export interface AppUsageEntry {
  packageName: string;
  appName: string;
  seconds: number;
}

export interface UsageSummary {
  startMs: number;
  endMs: number;
  totalSeconds: number;
  permissionGranted: boolean;
  apps: AppUsageEntry[];
  message?: string;
}

export function getCapabilities(): Promise<MobileCapabilities> {
  return invoke('plugin:activity-probe|get_capabilities');
}

export function requestUsagePermission(): Promise<MobileCapabilities> {
  return invoke('plugin:activity-probe|request_usage_permission');
}

export function getUsageSummary(startMs?: number, endMs?: number): Promise<UsageSummary> {
  return invoke('plugin:activity-probe|get_usage_summary', {
    payload: { startMs, endMs },
  });
}

export function requestScreenTimeAuthorization(): Promise<MobileCapabilities> {
  return invoke('plugin:activity-probe|request_screen_time_authorization');
}

export function getDeviceActivitySummary(startMs?: number, endMs?: number): Promise<UsageSummary> {
  return invoke('plugin:activity-probe|get_device_activity_summary', {
    payload: { startMs, endMs },
  });
}
