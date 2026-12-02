# Skill-Manager

在本机集中管理 Agent Skills，按需分配给 Codex、Claude Code 等 Agent。桌面端可以查看分配状态、比较副本差异、将修改拉回主库。来源、标签和个人备注保存在 SQLite，原版 `SKILL.md` 保留在主库。

## 本地开发

在 Windows 上准备 Node.js 26 和 pnpm，在仓库根目录运行：

```powershell
pnpm install
pnpm dev
```

桌面端默认使用 `~/.all-skill`。在「Agents」添加 Agent 并选择技能目录，即可管理分配。「同步差异」可以扫描已有技能并将它们收编入库。

## 通过 Agent 安装

运行 `pnpm build` 后执行 `pnpm sync:cli`，将 CLI 和安装器写入本机主库。把 `skill-manager-installer` 分配给常用 Agent，之后可以把 GitHub 链接、技能名和目标 Agent 一起发给它。只指定技能时默认入库，由你稍后分配。

## 参与开发

运行 `pnpm typecheck` 和 `pnpm test` 可进行类型检查和隔离测试。`pnpm test:desktop` 会构建并启动真实 Electron，验证矩阵分配、详情草稿、标签、Agent 设置和原生技能保护；需要可用的图形桌面，Linux 无桌面环境可使用 `xvfb-run -a pnpm test:desktop`。测试数据位于系统临时目录，截图在 `.test-temp/e2e/`。

技能库提供分配矩阵、来源分组与批量入口；点击 Skill 名打开阅读侧栏，标签即时保存，正文草稿在本次窗口会话内按 Skill 保留。Agents 页面合并平台配置、原生技能和主库多选分配。

Agents 的「导入」接受单个 JSON 对象，先在设置表单核对，点击保存后生效。例如（目录替换为本机实际路径）：

```json
{
  "id": "codex",
  "name": "OpenAI Codex",
  "icon": "terminal",
  "target_dir": "C:/Users/your-name/.codex/skills",
  "native_dirs_json": "[\"C:/Users/your-name/.codex/skills/.system\"]",
  "protected_names_json": "[]"
}
```

图标可选 `bot`、`code`、`terminal`、`sparkles`、`cpu`、`globe`，留空使用首字母。当前设计见 [规格说明](docs/SPEC.md)，实施范围见 [完成方案](docs/IMPLEMENTATION_PLAN.md)，后续讨论见 [开发待办](TODO.md)。
