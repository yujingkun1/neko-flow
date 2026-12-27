#!/usr/bin/env node

/**
 * Install and launch a built mobile package on a real Android emulator or an
 * iOS simulator. This is deliberately separate from smoke.mjs, which only
 * inspects package metadata and can run without a device runtime.
 */
import { existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const [, , platform, artifact] = process.argv;
const bundleId = process.env.NEKO_FLOW_BUNDLE_ID ?? 'com.yujingkun.nekoflow';

function fail(message) {
  console.error(`mobile device smoke failed: ${message}`);
  process.exit(1);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', stdio: options.stdio ?? 'pipe', ...options });
  if (result.error || result.status !== 0) {
    const details = result.stderr || result.stdout || result.error?.message || `exit ${result.status}`;
    fail(`${command} ${args.join(' ')} failed: ${details}`);
  }
  return result.stdout?.trim() ?? '';
}

function read(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  return result.error || result.status !== 0 ? '' : result.stdout?.trim() ?? '';
}

if (!platform || !artifact) fail('usage: node mobile/device-smoke.mjs <android|ios> <artifact-path>');
if (!existsSync(artifact)) fail(`artifact does not exist: ${artifact}`);

if (platform === 'android') {
  if (!statSync(artifact).isFile() || path.extname(artifact).toLowerCase() !== '.apk') {
    fail(`expected an APK file, got ${artifact}`);
  }
  const serial = process.env.ANDROID_SERIAL;
  const adbArgs = serial ? ['-s', serial] : [];
  run('adb', [...adbArgs, 'wait-for-device']);
  run('adb', [...adbArgs, 'install', '-r', artifact]);
  run('adb', [...adbArgs, 'shell', 'monkey', '-p', bundleId, '1']);
  let pid = '';
  for (let attempt = 0; attempt < 10 && !pid; attempt += 1) {
    pid = read('adb', [...adbArgs, 'shell', 'pidof', bundleId]);
    if (!pid) spawnSync('sleep', ['1']);
  }
  if (!pid) fail(`installed APK did not start ${bundleId}`);
  console.log(`Android install smoke passed for ${bundleId} on ${serial ?? 'default device'} (pid ${pid})`);
  process.exit(0);
}

if (platform === 'ios') {
  const appPath = artifact.endsWith('.app') ? artifact : path.dirname(artifact);
  if (!appPath.endsWith('.app') || !existsSync(path.join(appPath, 'Info.plist'))) {
    fail(`expected an iOS .app bundle containing Info.plist, got ${artifact}`);
  }
  const device = process.env.IOS_SIMULATOR_UDID || 'booted';
  run('xcrun', ['simctl', 'bootstatus', device, '-b']);
  run('xcrun', ['simctl', 'install', device, appPath]);
  run('xcrun', ['simctl', 'launch', device, bundleId]);
  console.log(`iOS simulator install smoke passed for ${bundleId} on ${device}`);
  process.exit(0);
}

fail(`unsupported platform ${platform}`);
