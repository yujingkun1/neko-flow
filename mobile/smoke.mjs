#!/usr/bin/env node

import { existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const [, , platform, artifact] = process.argv;
const expectedBundleId = process.env.NEKO_FLOW_BUNDLE_ID ?? 'com.yujingkun.nekoflow';

function fail(message) {
  console.error(`mobile smoke failed: ${message}`);
  process.exit(1);
}

if (!platform || !artifact) {
  fail('usage: node mobile/smoke.mjs <android|ios> <artifact-path>');
}
if (!existsSync(artifact)) fail(`artifact does not exist: ${artifact}`);
if (!statSync(artifact).isFile() && !statSync(artifact).isDirectory()) {
  fail(`artifact is not a file or app bundle: ${artifact}`);
}

if (platform === 'android') {
  if (!statSync(artifact).isFile() || path.extname(artifact).toLowerCase() !== '.apk') {
    fail(`expected an APK file, got ${artifact}`);
  }
  const aapt = process.env.AAPT ?? 'aapt';
  const result = spawnSync(aapt, ['dump', 'badging', artifact], { encoding: 'utf8' });
  if (result.error || result.status !== 0) {
    fail(`aapt could not inspect the APK. Install Android build-tools or set AAPT. ${result.stderr ?? result.error?.message ?? ''}`);
  }
  const packageLine = result.stdout.match(/^package: name='([^']+)'/m);
  if (!packageLine) fail('Android manifest has no package name');
  if (packageLine[1] !== expectedBundleId) {
    fail(`Android package ${packageLine[1]} does not match ${expectedBundleId}`);
  }
  if (!/^application-label:/m.test(result.stdout) && !/^application: label='/m.test(result.stdout)) {
    fail('Android manifest has no application label');
  }
  console.log(`Android APK smoke passed for ${packageLine[1]}: ${artifact}`);
  process.exit(0);
}

if (platform === 'ios') {
  const appPath = artifact.endsWith('.app') ? artifact : path.dirname(artifact);
  if (!appPath.endsWith('.app') || !existsSync(path.join(appPath, 'Info.plist'))) {
    fail(`expected an iOS .app bundle containing Info.plist, got ${artifact}`);
  }
  const plist = spawnSync('plutil', ['-extract', 'CFBundleIdentifier', 'raw', '-o', '-', path.join(appPath, 'Info.plist')], {
    encoding: 'utf8',
  });
  if (plist.error || plist.status !== 0) {
    fail(`plutil could not inspect Info.plist. ${plist.stderr ?? plist.error?.message ?? ''}`);
  }
  const bundleId = plist.stdout.trim();
  if (bundleId !== expectedBundleId) {
    fail(`iOS bundle ${bundleId} does not match ${expectedBundleId}`);
  }
  console.log(`iOS app smoke passed for ${bundleId}: ${appPath}`);
  process.exit(0);
}

fail(`unsupported platform ${platform}`);
