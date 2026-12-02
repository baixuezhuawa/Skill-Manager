# Skill-Manager 桌面端与 CLI 设计规格书

> [!IMPORTANT]
> 本规格书已严格对齐以下核心原则：
> 1. **零散目录清零**：全部数据、技能原件、CLI 与 Electron 运行缓存收口至 `%USERPROFILE%\.all-skill\`。
> 2. **零废话极简界面**：按键就是按键，介绍就是介绍，**不出现任何解释性提示小字**，空字段自动隐藏。
> 3. **原件一字不改**：中文总结、来源、标签、依赖说明统一存放在 `.all-skill/data/all-skill.db`，不篡改原版 `SKILL.md`。

---

## 1. 工程与运行时目录规范

* **源码工程目录**：`仓库根目录`
  * 技术栈：**Electron + React + TypeScript + Vite + Tailwind CSS**
  * 数据库引擎：Node 内置 `node:sqlite`（免 C++ 原生编译，与 CLI 脚本零依赖共享）
  * 进程策略：关闭窗口直接退出进程，不驻留系统托盘，不额外占后台内存
* **数据与运行收口目录**：`%USERPROFILE%\.all-skill\`

```text
%USERPROFILE%\.all-skill\
├── skills\                         # 主仓库（仅存放原版 Skill 文件夹）
│   ├── skill-manager-installer\    # 内置“安装skill”
│   ├── zread\
│   └── ...
├── data\
│   ├── all-skill.db                # SQLite 主数据库（WAL 模式）
│   ├── window-state.json           # 窗口尺寸记忆
│   └── backups\                    # 迁移前备份与冲突覆盖前快照
├── bin\
│   ├── all-skill-cli.mjs           # Node CLI 核心脚本
│   └── all-skill.cmd               # 全局命令入口（加入 User PATH）
└── cache\                          # Electron userData 强制重定位目录（禁止写入 AppData\Roaming）
```

```mermaid
flowchart LR
  UI["Electron 桌面端 (仓库根目录)"] -->|"直接读写 / fs.watch 热刷新"| DB["SQLite (data/all-skill.db)"]
  CLI["Agent 调用 all-skill.cmd"] -->|"WAL 并发写入"| DB
  CLI -->|"入库原件 / 清理 .agents 散落副本"| Repo["主仓库 (.all-skill/skills/)"]
  UI -->|"物理复制 / 哈希校验"| Repo
  Repo -->|"按勾选分配"| Agents["各 Agent 目标目录 (.claude / .codex / .gemini / .trae 等)"]
```

---

## 2. 数据库表结构设计（SQLite · 5 张表）

开启 `PRAGMA journal_mode = WAL;`，保证桌面端与 Agent 后台调用 CLI 同时读写时互不锁库。

```mermaid
erDiagram
  sources ||--o{ skills : "groups"
  skills ||--o{ assignments : "assigned_to"
  agents ||--o{ assignments : "receives"
  agents ||--o{ native_notes : "annotates"

  sources {
    TEXT id PK
    TEXT label
    TEXT url
    TEXT note
    INTEGER created_at
  }

  skills {
    TEXT id PK
    TEXT title_zh
    TEXT summary_zh
    TEXT source_id FK
    TEXT source_url
    TEXT tags_json
    TEXT dep_note
    TEXT user_note
    TEXT content_hash
    INTEGER installed_at
    INTEGER updated_at
  }

  agents {
    TEXT id PK
    TEXT name
    TEXT icon
    TEXT target_dir
    TEXT native_dirs_json
    TEXT protected_names_json
    INTEGER sort_order
  }

  assignments {
    TEXT skill_id PK
    TEXT agent_id PK
    TEXT synced_hash
    INTEGER synced_at
  }

  native_notes {
    TEXT agent_id PK
    TEXT skill_name PK
    TEXT title_zh
    TEXT tags_json
    TEXT note
  }
```

### 字段说明

* **`sources`（套件 / 下载来源表）**
  * `id`：唯一标识（如 `github:mattpocock/skills`、`local:custom`）
  * `label`：中文分组名（如 `Matt Pocock 工程套件`、`个人自建`）
  * `url`：来源仓库或页面地址
  * `note`：来源级附带说明
* **`skills`（主仓库技能元数据表）**
  * `id`：Skill 文件夹名称（主仓库内唯一）
  * `title_zh`：中文简短标题（如 `方案连环拷问`）
  * `summary_zh`：中文功能介绍（直接用于列表展示，代替晦涩英文）
  * `source_id` / `source_url`：所属套件 ID 与下载链接
  * `tags_json`：标签数组（如 `["求职", "简历"]`）
  * `dep_note`：结构化文本，醒目提示“前置搭档 Skill”与“外部 CLI / 环境依赖”
  * `user_note`：个人备注
  * `content_hash`：全目录所有文件按相对路径排序计算的聚合 SHA-256
* **`agents`（Agent 配置表）**
  * `icon`：内置图标键（`bot`、`code`、`terminal`、`sparkles`、`cpu`、`globe`），为空时显示名称首字母；启动时兼容迁移旧数据库。
  * `target_dir`：可分配副本的目标目录（如 `%USERPROFILE%\.claude\skills`）
  * `native_dirs_json`：该平台的原生内置目录列表（只读展示，支持多目录）
  * `protected_names_json`：位于 `target_dir` 内的原生保护白名单（如 Claude 的 `academy-guide`、`claude-api`、`discernment-nudge`；所有以 `.` 开头的系统目录如 `.system`、`.kits` 默认全局忽略）
* **`assignments`（分配映射表）**
  * 记录某 Skill 当前分配给了哪些 Agent，以及复制当时的 `synced_hash`
* **`native_notes`（原生技能标签备注表）**
  * 为各平台自带的原生 Skill 独立记录中文标签、标题与备注，不改动任何系统内置文件

---

## 3. 界面与交互

### 通用布局

左侧主导航固定为 `技能库` ｜ `Agents` ｜ `同步差异`，通过导航高亮表示当前位置，主区域不重复显示页面大标题。工具栏固定，条目区域独立滚动。沿用紧凑浅色界面、图标按钮和极简文案；空依赖和空备注不渲染。

### 技能库

- 工具栏：短搜索框、标签筛选、分组／平铺切换、浅橙色「同步扫描」。搜索覆盖 Skill 原名、中文标题、简介、标签和来源。
- 默认分配矩阵：每行一个 Skill，每列一个 Agent。技能名列与表头固定，Agent 列等宽，列头居中显示统一图标，鼠标悬停或键盘聚焦时显示完整名称。
- 分配格支持键盘与读屏，名称包含 Skill、Agent 及当前分配状态；成功后刷新勾选，失败保留原状态并显示错误。无分配目录或受保护名称不可操作。
- 同源两项以上组成可折叠分组，默认折叠。每个 Agent 列显示组内已分配数／总数。独立「批量分配」入口选择 Agent 和分配／撤回，显示实际影响数量；仅操作需要改变状态的技能。
- 多选和整组操作先检查所有目标与保护名称，再逐项执行。文件系统操作仍按单个技能提交；中途发生 I/O 错误时显示错误并刷新实际状态，不承诺跨技能事务回滚。

### 详情侧栏与标签

- 点 Skill 名打开详情并高亮当前行。窗口内容宽度至少 1350px 时矩阵和侧栏并排；较窄窗口使用抽屉，支持 Escape 关闭和键盘焦点限制。
- 默认阅读态：原名标题、中文标题、简介、标签、依赖、备注、来源。来源按钮整块可点击，GitHub 来源显示为 `owner/repo ↗`。「预览原文」「打开目录」放在内容上方，删除位于更多菜单。
- 「编辑」调整中文标题、简介、来源、依赖、备注，保存或取消。草稿按 Skill 分别保存在本次窗口会话内，切换技能、关闭详情或切换导航不会丢失；取消丢弃当前草稿，保存后返回阅读态。退出应用不保留未保存草稿。
- 阅读态「添加标签」可搜索全库标签、复用或创建标签，连续多选并即时保存。移除标签只更新当前 Skill，且不会改写原版 `SKILL.md`。正文草稿不包含标签，避免覆盖标签的即时更新。

### Agents

- 左侧图标与完整名称列表，提供添加、导入入口。右侧固定显示选中 Agent 的搜索、全部／已分配／原生筛选、「分配技能」及设置入口。
- 「全部」展示该 Agent 已分配与原生技能；「分配技能」从主库搜索、多选并一次提交，显示影响数量；已分配与受保护技能不可重复勾选。已有分配可撤回；原生技能仅可预览、打开目录和编辑数据库标签备注。
- 设置可编辑名称、图标、分配目录、多个原生目录及受保护名称，并提供目录打开／选择入口。保留修改分配目录前先撤回全部技能的规则。
- 导入单个 Agent JSON 配置后先展示设置表单，保存才写数据库。格式见 README；这只是配置导入，不加载可执行插件。

### 同步差异

保留原有扫描、收编、查看文件差异、拉回主库、主库还原、补齐副本和散落清理功能。顶部「重新扫描」固定，下方差异条目独立滚动。删除和覆盖继续采用原有确认流程。

### 范围边界

`TODO.md`「待讨论」中的行列联动高亮、自定义排序、最近安装排序、本地修改冲突确认、首次启动引导和贡献适配框架未纳入本次实现。

---

## 4. 双向同步与哈希校验逻辑

| 动作 | 执行逻辑 | 对主仓库 / 外部目录的影响 |
| :--- | :--- | :--- |
| **勾选分配** | 将 `~/.all-skill/skills/<id>` 物理复制到 `target_dir/<id>`，写入 `assignments` 并记录 `synced_hash` | 外部获得独立完整副本，不改写 `SKILL.md` |
| **取消分配** | 删除 `target_dir/<id>` 副本，移除该条 `assignments` 记录 | 主仓库原件与中文备注、标签完整保留 |
| **点击 `[同步扫描]`** | 递归计算主仓库与各平台目录内每个 Skill 文件夹的全文件聚合 SHA-256（跳过 `.*` 与 `protected_names`） | 生成三类差异清单：`未入库新技能`、`外部副本已改`、`目标副本缺失` |
| **点击 `[拉回主库]`** | 备份主仓库旧版至 `data/backups/`，用外部新文件覆盖主仓库并更新 `content_hash`，同时询问/一键推送到其余已勾选平台 | 外部定制改动安全回流 |
| **点击 `[主库还原]`** | 用主仓库原件重新覆盖外部 `target_dir/<id>` | 丢弃外部意外修改，恢复一致 |
| **自动热刷新** | Electron 主进程监听 `data/all-skill.db` 变更 | CLI 入库后桌面端列表即时刷新 |

---

## 5. CLI 接口与内置“安装skill”协议

### CLI 命令设计（`all-skill.cmd`）

* `all-skill upsert --dir <path> --json <meta-file-or-string>`
  * 校验 `<path>/SKILL.md` 存在，计算聚合哈希并复制到 `~/.all-skill/skills/<id>`。
  * 将中文标题（`title_zh`）、中文功能总结（`summary_zh`）、来源（`source_id` / `source_url` / `source_label`）、标签（`tags`）、依赖说明（`dep_note`）、个人备注（`user_note`）写入或更新至 `all-skill.db`。
  * **默认策略**：不自动创建任何 `assignments` 记录（除非显式传 `--assign <agent_id>`）。
* `all-skill clean-scatter --name <skill_id>`
  * 检查并移除 `npx skills` 等安装器顺手落在 `~/.agents/skills/<skill_id>` 的散落副本，防止跨平台污染。
* `all-skill list [--json]` / `all-skill sources [--json]`
  * 供 Agent 在安装前查询已有来源分组与标签体系，自动对齐命名。

### 内置 `skill-manager-installer`（安装 Skill）工作流

该 Skill 存放在 `~/.all-skill/skills/skill-manager-installer/SKILL.md`，启用给任意 Agent 后，当你说“帮我安装 xxx skill”时，Agent 自动执行：

1. 先查 `all-skill sources --json` 获取现有来源与标签规范。
2. 从 GitHub / 本地路径下载目标 Skill 到临时目录，检查其附属脚本、CLI 要求以及同仓库关联 Skill。
3. 自动提炼中文标题、中文功能总结、推荐标签、来源信息与完整依赖说明（`dep_note`）。
4. 调用 `all-skill upsert` 入库至 `~/.all-skill/`，若通过 `npx skills` 安装则执行 `all-skill clean-scatter` 清理 `~/.agents/skills`。
5. 向你汇报入库摘要；若没有额外要求，**保持未分配状态**，由你在桌面端按需勾选平台。
