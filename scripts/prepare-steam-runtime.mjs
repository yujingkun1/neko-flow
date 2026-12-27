#!/usr/bin/env node

/**
 * Locate the Steamworks redistributable selected by steamworks-sys and stage
 * it beside a Steam build. The SDK itself is never committed to this repo.
 *
 * Examples
 *   node scripts/prepare-steam-runtime.mjs --check
 *   node scripts/prepare-steam-runtime.mjs --output ./steam-runtime --app-id 480 --write-appid
 */

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir, platform, arch } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';

function readArg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function hasFlag(name) {
  return process.argv.includes(name);
}

function fail(message) {
  console.error(`steam-runtime: ${message}`);
  process.exitCode = 1;
}

function targetName() {
  const requested = (readArg('--platform') || process.platform).toLowerCase();
  if (requested === 'win32' || requested === 'windows' || requested === 'win') return 'windows';
  if (requested === 'darwin' || requested === 'macos' || requested === 'mac') return 'macos';
  if (requested === 'linux') return 'linux';
  throw new Error(`unsupported platform ${requested}`);
}

function runtimeNames(target) {
  if (target === 'windows') return ['steam_api64.dll', 'steam_api.dll'];
  if (target === 'macos') return ['libsteam_api.dylib'];
  return ['libsteam_api.so'];
}

function platformFolders(target) {
  if (target === 'windows') return ['win64'];
  if (target === 'macos') return ['osx'];
  return arch() === 'arm64' ? ['linuxarm64', 'linux64'] : ['linux64'];
}

function walkSteamRegistry() {
  const roots = [
    process.env.CARGO_HOME || join(homedir(), '.cargo'),
    join(homedir(), '.cargo'),
  ];
  const results = [];
  for (const root of roots) {
    const sourceRoot = join(root, 'registry', 'src');
    if (!existsSync(sourceRoot)) continue;
    for (const index of readdirSync(sourceRoot, { withFileTypes: true })) {
      if (!index.isDirectory()) continue;
      const indexRoot = join(sourceRoot, index.name);
      for (const packageName of readdirSync(indexRoot, { withFileTypes: true })) {
        if (!packageName.isDirectory() || !packageName.name.startsWith('steamworks-sys-')) continue;
        results.push(join(indexRoot, packageName.name, 'lib', 'steam', 'redistributable_bin'));
      }
    }
  }
  return results;
}

function sourceCandidates(target) {
  const explicit = [
    process.env.NEKO_FLOW_STEAM_RUNTIME_DIR,
    process.env.STEAMWORKS_RUNTIME_DIR,
    process.env.STEAMWORKS_SDK_ROOT,
    process.env.STEAM_SDK_LOCATION,
  ].filter(Boolean).map(resolve);
  const roots = [...explicit, ...walkSteamRegistry()];
  const candidates = [];
  for (const root of roots) {
    const base = existsSync(root) && statSync(root).isFile() ? dirname(root) : root;
    for (const folder of platformFolders(target)) {
      for (const name of runtimeNames(target)) {
        candidates.push(join(base, 'redistributable_bin', folder, name));
        candidates.push(join(base, folder, name));
      }
    }
    for (const name of runtimeNames(target)) candidates.push(join(base, name));
  }
  return [...new Set(candidates)];
}

function locateRuntime(target) {
  const found = sourceCandidates(target).find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
  return found ? resolve(found) : undefined;
}

function configuredAppId() {
  const raw = readArg('--app-id') || process.env.NEKO_FLOW_STEAM_APP_ID || process.env.STEAM_APP_ID || process.env.SteamAppId;
  if (!raw) return undefined;
  const appId = Number.parseInt(raw, 10);
  return Number.isInteger(appId) && appId > 0 ? appId : undefined;
}

let target;
try {
  target = targetName();
  const runtime = locateRuntime(target);
  const result = {
    target,
    architecture: arch(),
    runtime: runtime || null,
    runtimePresent: Boolean(runtime),
    appId: configuredAppId() || null,
    source: runtime ? (runtime.includes('steamworks-sys-') ? 'steamworks-sys redistributable' : 'configured SDK') : null,
  };
  console.log(JSON.stringify(result, null, 2));

  if (hasFlag('--check')) {
    if (!runtime) fail(`未找到 ${runtimeNames(target).join(' 或 ')}。设置 STEAMWORKS_SDK_ROOT，或先执行 cargo fetch 以使用 steamworks-sys 自带 redistributable。`);
    if (hasFlag('--require-app-id') && !result.appId) fail('缺少有效 Steam App ID。请设置 NEKO_FLOW_STEAM_APP_ID 或传入 --app-id。');
    if (process.exitCode) process.exit();
  }

  const output = readArg('--output');
  if (!output) {
    if (!hasFlag('--check')) fail('复制模式需要 --output 目录');
    process.exit();
  }
  if (!runtime) fail('无法复制 Steam runtime，因为运行库不存在');
  mkdirSync(resolve(output), { recursive: true });
  const destination = join(resolve(output), runtimeNames(target)[0]);
  copyFileSync(runtime, destination);
  const appId = configuredAppId();
  if (hasFlag('--write-appid')) {
    if (!appId) fail('--write-appid 需要有效的 Steam App ID');
    else writeFileSync(join(resolve(output), 'steam_appid.txt'), `${appId}\n`, 'utf8');
  }
  writeFileSync(
    join(resolve(output), 'steam_runtime_manifest.json'),
    `${JSON.stringify({
      platform: target,
      architecture: arch(),
      runtimeFile: runtimeNames(target)[0],
      appId: appId || null,
      requiresSteamClient: true,
      placement: 'same directory as the application executable',
    }, null, 2)}\n`,
    'utf8',
  );
  if (!process.exitCode) console.log(`steam-runtime: staged ${destination}`);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
