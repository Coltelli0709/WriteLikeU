# 构建与本地数据边界

## Windows 运行配置

桌面版启动后创建 %APPDATA%\WriteLikeU\config\settings.json。使用「存储设置」按钮选择目录，变更会立即保存。可在退出软件后手工编辑 JSON。version 为 1，libraries 和 exports 为绝对目录。路径通过系统目录选择器取得，不在程序安装目录内写入用户数据。

| 内容 | 默认位置 | 删除配置目录后的结果 |
|---|---|---|
| 路径偏好 | 配置目录的 settings.json | 重置 |
| 默认字体库 | 配置目录的 libraries，每套一个 UUID.wlu | **一起删除，先导出备份** |
| 原图草稿和桌面浏览器状态 | 配置目录的 profile | 一起删除 |
| 自定义库目录 | 用户指定目录 | 文件仍在，重新指定该目录即可 |
| 导出的文件 | 系统下载目录中的 WriteLikeU 或用户指定位置 | 位于配置目录外的文件仍在 |

更换库目录时切换当前库列表，旧库不自动移动。需要迁移时先导出，再切换目录导入。外接盘断开时请重新选择可用目录。为避免误覆盖，同名下载会尝试附加编号。桌面版和浏览器版的本地数据相互独立。旧版桌面浏览器草稿没有自动迁移，可用旧版导入原图，或在新版本重新采集。网页版使用当前站点 IndexedDB。Android 使用应用私有 WebView 存储，禁止系统备份。清理站点、清除应用数据或卸载前请另外备份各套 .wlu。

删除 Windows 配置不会清除浏览器、手机、外接盘、聊天软件、系统备份、已导出文件或接收方副本。配置清理和发布隔离是独立的，构建本身无需先删除任何个人文件。

## 同步构建

使用 Windows、Python 3.11+、Node 20+、JDK 21、Android SDK Platform 36 和 Build Tools 36.0.0。首次构建在项目根目录运行以下命令。

 ```powershell
npm ci --prefix electron
.\build.ps1
```

构建脚本读取 electron/package.json 的三段版本号，每段 0 到 999。Android versionCode = 主版本 × 1000000 + 次版本 × 1000 + 修订号。更新时递增版本号，并同步 npm 锁文件。两个包共享版本号。默认从 electron/node_modules/electron/dist 和 ANDROID_HOME、ANDROID_SDK_ROOT 或用户目录下 AppData\Local\Android\Sdk 查找构建工具。可传 -ElectronDist 和 -AndroidSdk，或在项目下单独创建不入库的 config/build.local.json，字段为 electronDist 和 androidSdk。此配置只供构建，不进入应用。

输出为 version/<版本>/WriteLikeU/ 整个目录、同内容的 Windows ZIP 与同级 APK。若目录已存在，会给新目录附加时间，避免覆盖。旧版 version/WriteLikeU 不随新版本更新。分发时只需从本次打印的 Verified paired release 目录取 Windows ZIP 与 APK，不能直接发布整个 version/、项目工作区或个人的 config/。Windows 需要目标设备安装 Python 依赖与完整 XeLaTeX 环境。EXE 未作 Authenticode 签名。

测试版自动生成 config/android-test.p12，使用通用测试证书，仅供本地验证。不要将测试证书用于商店发布。删除项目 config/ 不会影响已经生成的包，但重建测试密钥后不能覆盖安装旧签名的 APK，卸载前请导出字体库。正式签名使用外部密钥，通过环境变量 WLU_SIGNING_KEY、WLU_SIGNING_ALIAS 和 WLU_SIGNING_PASSWORD 提供。密钥与密钥库密码需一致，密码不写入命令行、文档或构建产物。APK 签名证书的公开信息在 APK 内可见，正式证书应使用可公开信息。

## 发布检查

- release.py 在独立空目录构建，只复制列出的应用代码、图标、静态资源、内置底稿、必要的 Electron 运行时和 MathJax 离线组件、许可证。不会遍历复制用户选择的目录或整个 static/。完成 APK 签名验证、文件清单、路径和跨端资源内容检查后，才整体移入版本目录。
- 配置文件、签名材料、字体库、原始照片、正文、缓存和样例导出不属于发布输入。即使本机仍有配置也不会自动带入。不要用个人材料替换清单中规定的公共示例或把敏感信息直接写进源代码。发布源码前检查 Git 暂存区，忽略规则无法移除已提交的文件。
- .wlu 包含可复用的笔迹。PDF 可看到正文和实际字形，PNG 可能含桌面照片和环境信息，TTF 与 LaTeX 源包可包含所选两库的所有写法。这些由用户主动导出的内容不会自动加入软件分发包。分享前检查实际内容和底字字体的分发许可。
- 本地测试包括 node test_books.js、node test_ink.js、python test_mix.py、python test_app.py、python test_guided.py、python test_variants.py 和 python test_thousand.py。安装 Electron 后可运行 electron\node_modules\.bin\electron.cmd test_ui.cjs 验证页面切换、改名、映射纠正、跨库复制与剪切、选字、采纳、双库持久化和排版。应在 Android 模拟器或手机验证底部导航、系统返回、选中后出现的操作栏、导入、离线公式、PDF 保存与分享。
