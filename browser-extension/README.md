# Neko Flow 浏览器网址追踪扩展

这个扩展把当前活动标签的 hostname 发送给本机 Neko Flow，用来补充桌面时间轴。它只发送类似 `github.com` 的 hostname，不读取页面内容，也不发送路径、查询参数或片段。

## 安装

- Chrome 或 Edge 打开 `chrome://extensions` 或 `edge://extensions`，开启开发者模式，选择“加载已解压的扩展程序”，选中本目录。
- Firefox 打开 `about:debugging#/runtime/this-firefox`，选择“临时载入附加组件”，选中本目录的 `manifest.json`。

安装后打开扩展的“选项”，把 Neko Flow 应用数据目录里的 `browser-bridge.json` 中 `token` 填入。默认端口是 `17879`。Neko Flow 运行时只监听 `127.0.0.1`，并校验扩展 Origin 和 token，扩展无法把数据发送到远程主机。

关闭“启用网址追踪”即可暂停发送。清空 token 后扩展不会发送任何数据。
