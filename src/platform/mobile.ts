import { invoke } from '@tauri-apps/api/core';
import { isTauri } from './runtime';

export interface MobileCapabilities {
  platform: string;
  canReadAppUsage: boolean;
  usagePermissionGranted: boolean;
  canRequestUsagePermission: boolean;
  canReadActiveApp: boolean;
  canReportPresence: boolean;
  requiresUserAction: boolean;
  message?: string;
}

export interface MobileUsageEntry {
  packageName: string;
  appName: string;
  seconds: number;
}

export interface MobileUsageSummary {
  startMs: number;
  endMs: number;
  totalSeconds: number;
  permissionGranted: boolean;
  apps: MobileUsageEntry[];
  message?: string;
}

export async function getMobileCapabilities(): Promise<MobileCapabilities | undefined> {
  if (!isTauri()) return undefined;
  try {
    return await invoke<MobileCapabilities>('plugin:activity-probe|get_capabilities');
  } catch {
    return undefined;
  }
}

export async function requestMobileUsagePermission(): Promise<MobileCapabilities | undefined> {
  if (!isTauri()) return undefined;
  try {
    return await invoke<MobileCapabilities>('plugin:activity-probe|request_usage_permission');
  } catch {
    return undefined;
  }
}

export async function getMobileUsageSummary(startMs?: number, endMs?: number): Promise<MobileUsageSummary | undefined> {
  if (!isTauri()) return undefined;
  try {
    return await invoke<MobileUsageSummary>('plugin:activity-probe|get_usage_summary', {
      payload: { startMs, endMs },
    });
  } catch {
    return undefined;
  }
}
