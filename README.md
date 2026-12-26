# Neko Flow

一个隐私优先、跨平台的专注伴侣。每一段专注都会变成小猫 Mochi 的经验、金币和成长记录。

Neko Flow 的产品方向参考了桌面宠物与自动时间追踪工具的优点，但采用原创品牌、原创交互和本地优先的数据模型。桌面端目标平台包括 Windows、macOS 和 Linux，移动端将提供 Android / iOS 的宠物小屋、专注状态与小组件体验。

## 当前迭代

**Iteration 01 · Focus Garden** 已完成

**Iteration 02 · Activity Timeline** 已完成基础闭环

**Iteration 03 · Companion Window** 已完成桌面伴侣窗口入口和本地数据导出

**Iteration 04 · Private Activity** 已完成活动记录控制和真实时间轴片段

- 深色「心流场」首页与响应式移动布局
- 25 分钟专注计时，支持开始、暂停、继续、完成和重置
- 本地优先的宠物成长规则，包含经验、等级、金币、饱腹度、亲密度和心情
- 宠物喂养与成长里程碑
- 今日应用时长分布和可视化时间轨迹
- 隐私模式、桌面伴侣模式、声音反馈等设置开关
- `localStorage` 版本化存储，浏览器刷新后保留进度
- 桌面壳活动采样会将当前应用名按 15 秒粒度写入本地应用时长，浏览器预览提供安全回退
- 桌面伴侣窗口入口，支持置顶、独立小窗、开始 / 暂停 / 完成专注
- 设置页支持导出本地 JSON 数据，桌面工具链已锁定为当前 Rust 环境可用的版本
- 活动记录支持总开关和应用黑名单，黑名单应用不会进入排行或时间轴
- 真实采样会合并相邻时间轴片段，本地 v1 数据会自动迁移到 v2
- Tauri 2 桌面壳配置，准备接入 Windows / macOS / Linux 原生能力
- macOS、Windows、Linux 当前活动窗口探针已接入，权限不足或工具缺失时自动回退

浏览器预览使用安全回退名称，桌面壳运行时会读取平台活动窗口接口。所有采样默认保存在本机，黑名单和暂停状态会立即生效。

## 本地运行

```bash
npm install
npm run dev
```

打开 <http://localhost:1420>。

## 质量检查

```bash
npm run check
npm test
npm run build
```

公共仓库的 CI 会在 Windows、macOS 和 Linux 上重复执行 Web 检查，并验证 Tauri Rust 桌面壳依赖。

## 桌面端开发

需要 Rust 与 Tauri 2 的系统依赖。

```bash
npm run tauri dev
```

桌面端使用 Tauri 2 + React + TypeScript。Rust 端通过 `get_platform_snapshot` 命令提供平台信息和当前活动窗口的轻量摘要，默认不会记录键盘内容或屏幕截图。

## 目录结构

```text
src/
  components/       UI 组件和像素宠物
  core/             领域模型、成长规则、存储、活动采样
  platform/         浏览器和 Tauri 运行时适配
src-tauri/
  src/main.rs       桌面入口和跨平台活动窗口探针
  tauri.conf.json   桌面窗口和打包配置
```

## 隐私设计

- 默认不需要账号
- 默认只保存应用名称、类别、使用时长和专注事件
- 不记录具体键盘输入，不截图
- 数据默认保存在本机
- 云同步和浏览器网站统计作为后续可选功能
- 所有统计都应该有暂停、黑名单和清除入口

## 迭代路线

### Iteration 02 · Activity Timeline

- Tauri 原生活动采样服务（基础接口已完成，仍需在各系统实机验证）
- 空闲检测与锁屏 / 休眠切片
- 手动修正和本地 SQLite 数据库

### Iteration 03 · Desktop Companion

- 独立桌宠窗口入口（基础窗口已完成，下一步接入拖动与鼠标穿透）
- 鼠标穿透、拖动、置顶、多显示器
- Windows、macOS、Linux 安装包与自动启动
- 轻量模式和低帧率策略

### Iteration 05 · Sync Garden

- 设备身份与离线优先同步
- 宠物、任务、专注会话的冲突合并
- Windows + macOS + Linux 的多端接力
- Android / iOS 共享宠物小屋与专注状态

### Iteration 06 · Mobile Companion

- Android UsageStats 与悬浮提醒的可选接入
- iOS 小组件、Live Activity、锁屏状态
- 权限说明、隐私清单和商店审核材料
- 鸿蒙能力评估与受限权限申请

## 许可证

MIT
