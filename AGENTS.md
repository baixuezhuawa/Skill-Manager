# Skill-Manager 项目开发规范

## 项目定位与目录边界
- 源码目录：`仓库根目录`（详细架构与表结构见 `docs/SPEC.md`）。
- 桌面快捷方式 `%USERPROFILE%\Desktop\Skill Manager.lnk` 直接指向 `release\win-unpacked\Skill-Manager.exe`。
- 运行时唯一数据根目录：`%USERPROFILE%\.all-skill\`（包含 `skills\`、`data\all-skill.db`、`bin\`、`cache\`）。
- 自动化测试必须通过环境变量 `ALL_SKILL_HOME` 和 `ALL_SKILL_SCATTER_DIR` 隔离到临时目录，严禁读写用户的真实 `~/.all-skill` 或各 Agent 目录。

## UI 极简“零废话”红线
- 按键就是按键（图标 + 2~4 字精准动词，如 `同步扫描`、`打开目录`、`拉回主库`、`主库还原`），介绍就是介绍。
- 严禁在页面标题下方、区域头部、弹窗内、输入框下方或按钮旁添加任何解释性副标题、引导语或提示小字。
- `dep_note` 或 `user_note` 为空时直接不渲染对应节点，严禁显示“暂无依赖”“暂无备注”等占位文案。

## 零散目录清零与打包红线
- `electron/main.ts` 顶部必须在 `app.whenReady()` 之前将 `userData`、`sessionData`、`logs` 重定位至 `~/.all-skill/cache`，严禁删除或后移，确保 `AppData\Roaming` 下不生成任何缓存目录。
- `electron-builder` 保持 `win.target: ["dir"]` 与 `signAndEditExecutable: false`，严禁改为单文件 portable exe（避免每次启动向 `%TEMP%` 解压临时目录）。
- 窗口关闭时直接 `app.quit()`，不做托盘常驻或后台进程。

## 数据库与原件只读红线
- 必须使用 Node / Electron 内置的 `node:sqlite`（`DatabaseSync`，开启 WAL 模式），严禁引入 `better-sqlite3` 等原生 C++ 模块（避免与本机 Node v26 / Electron 45 产生 ABI 冲突）。
- 中文标题、中文简介、标签、来源、依赖说明与备注统一保存在 `data/all-skill.db`，严禁修改 `skills/` 下的原版 `SKILL.md`。

## 模块职责速查
- `src/core/`：SQLite 初始化与 5 张表、聚合 SHA-256 哈希、frontmatter 解析、双向同步与差异扫描引擎。
- `src/cli/all-skill-cli.ts`：打包为单文件 `dist-cli/all-skill-cli.mjs`，供 Agent 的 `skill-manager-installer` 调用。
- `electron/`：主进程 IPC、文件监听热刷新（`data/` 目录 200ms 防抖）、窗口尺寸记忆与安全预加载桥。
- `src/renderer/`：3 视图极简桌面 UI（`技能库`、`Agents`、`同步差异`）；`Agents` 合并原生技能与平台目录管理。
- `resources/skill-manager-installer/`：内置安装器技能模板。

## 平台背景与约束
- `~/.agents/skills` 作为全局散落监控目录应始终保持为空（`cleanScatter` 负责清理，避免 Antigravity/Codex 绕过平台开关自动加载）。
- Claude 目录内的 `academy-guide`、`claude-api`、`discernment-nudge` 属于受保护的原生专属技能，不可被同步删除或覆盖。

## 常用命令
- 运行测试：`pnpm test`
- 类型检查：`pnpm typecheck`
- 桌面交互测试：`pnpm test:desktop`（启动真实 Electron；测试数据隔离在系统临时目录，截图输出至 `.test-temp/e2e/`）
- 开发启动：`pnpm dev`
- 同步 CLI 与内置安装器至 `~/.all-skill`：`pnpm sync:cli`
- 打包桌面端并同步 CLI（Windows 国内镜像加速）：
  ```powershell
  $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
  $env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder-binaries/"
  pnpm dist:dir
  ```
- 注意：修改 `src/core/`、`src/cli/` 或 `resources/skill-manager-installer/` 后，必须执行 `pnpm build && pnpm sync:cli`（或 `pnpm dist:dir`），确保 `~/.all-skill/bin` 与桌面程序同步更新。
