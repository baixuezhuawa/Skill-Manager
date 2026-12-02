import React, { useRef, useState } from "react";
import {
  Plus,
  Upload,
  Edit3,
  FolderOpen,
  X,
  Save,
  Trash2,
  FileText,
  Check,
} from "lucide-react";
import type { Agent, NativeSkill, Skill, Snapshot } from "../core/types";
import { parseAgentConfig } from "../shared/agent-config";
import {
  AgentIcon,
  Button,
  Field,
  Modal,
  SearchBox,
  iconOptions,
  tags,
  matchesSkill,
} from "./ui";

export function AgentsView({
  data,
  native,
  selected,
  busy,
  onSelect,
  onAdd,
  onImport,
  onEdit,
  onAssign,
  onUnassign,
  onDetail,
  onNative,
  onPreview,
  onOpen,
  onError,
}: {
  data: Snapshot;
  native: NativeSkill[];
  selected: string;
  busy: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onImport: (agent: Agent) => void;
  onEdit: (agent: Agent) => void;
  onAssign: (agent: Agent) => void;
  onUnassign: (skill: Skill, agent: Agent) => void;
  onDetail: (skill: Skill) => void;
  onNative: (item: NativeSkill) => void;
  onPreview: (item: NativeSkill) => void;
  onOpen: (path: string) => void;
  onError: (error: string) => void;
}) {
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all");
  const input = useRef<HTMLInputElement>(null);
  const agent = data.agents.find((a) => a.id === selected) ?? data.agents[0];
  const assigned = data.skills.filter((s) =>
    data.assignments.some(
      (a) => a.agent_id === agent?.id && a.skill_id === s.id,
    ),
  );
  const assignedRows = assigned.filter((s) => matchesSkill(s, search));
  const nativeRows = native.filter(
    (n) =>
      n.agent_id === agent?.id &&
      [n.skill_name, n.title_zh, n.description, n.tags_json, n.note]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  return (
    <div className="agents-view">
      <section className="agent-directory" aria-label="Agent 列表">
        <div className="agent-directory-tools">
          <Button icon={Plus} onClick={onAdd}>
            添加
          </Button>
          <Button icon={Upload} onClick={() => input.current!.click()}>
            导入
          </Button>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            aria-label="导入 Agent 配置"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file)
                void file
                  .text()
                  .then((text) =>
                    onImport(parseAgentConfig(text, data.agents.length)),
                  )
                  .catch((error) => onError(String(error)));
              e.target.value = "";
            }}
          />
        </div>
        <div className="agent-directory-scroll">
          {data.agents.map((a) => (
            <button
              key={a.id}
              className={
                "agent-choice " + (a.id === agent?.id ? "selected" : "")
              }
              aria-pressed={a.id === agent?.id}
              onClick={() => {
                onSelect(a.id);
                setSearch("");
              }}
            >
              <AgentIcon agent={a} />
              <span>{a.name}</span>
              <span className="count">
                {data.assignments.filter((x) => x.agent_id === a.id).length}
              </span>
            </button>
          ))}
        </div>
      </section>
      <section
        className="agent-workspace"
        aria-label={agent?.name ?? "Agent 技能"}
      >
        {agent ? (
          <>
            <div className="agent-heading">
              <div>
                <AgentIcon agent={agent} />
                <h2>{agent.name}</h2>
              </div>
              <div className="row-actions">
                {agent.target_dir && (
                  <Button
                    icon={FolderOpen}
                    onClick={() => onOpen(agent.target_dir)}
                  >
                    打开目录
                  </Button>
                )}
                <Button icon={Edit3} onClick={() => onEdit(agent)}>
                  设置
                </Button>
              </div>
            </div>
            <div className="toolbar agent-toolbar">
              <SearchBox value={search} onChange={setSearch} />
              <select
                aria-label="Agent 技能筛选"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">全部</option>
                <option value="assigned">已分配</option>
                <option value="native">原生</option>
              </select>
              <Button
                icon={Plus}
                variant="primary"
                disabled={busy || !agent.target_dir}
                onClick={() => onAssign(agent)}
              >
                分配技能
              </Button>
            </div>
            <div className="agent-skill-scroll">
              {filter !== "native" &&
                assignedRows.map((s) => (
                  <article className="agent-skill" key={s.id}>
                    <div className="skill-copy">
                      <button
                        className="skill-name"
                        onClick={() => onDetail(s)}
                      >
                        {s.id}
                      </button>
                      <span className="status-label">已分配</span>
                      {s.summary_zh && <p>{s.summary_zh}</p>}
                      <div className="tags">
                        {tags(s.tags_json).map((t) => (
                          <span key={t}>{t}</span>
                        ))}
                      </div>
                    </div>
                    <Button
                      icon={X}
                      disabled={busy}
                      onClick={() => onUnassign(s, agent)}
                    >
                      撤回
                    </Button>
                  </article>
                ))}
              {filter !== "assigned" &&
                nativeRows.map((n) => (
                  <article className="agent-skill" key={n.path}>
                    <div className="skill-copy">
                      <strong>{n.skill_name}</strong>
                      <span className="status-label native">原生</span>
                      {n.description && <p>{n.description}</p>}
                      <div className="tags">
                        {tags(n.tags_json).map((t) => (
                          <span key={t}>{t}</span>
                        ))}
                      </div>
                      {n.note && <p>{n.note}</p>}
                    </div>
                    <div className="row-actions">
                      <Button icon={FileText} onClick={() => onPreview(n)}>
                        预览原文
                      </Button>
                      <Button icon={Edit3} onClick={() => onNative(n)}>
                        编辑标签
                      </Button>
                      <Button icon={FolderOpen} onClick={() => onOpen(n.path)}>
                        打开目录
                      </Button>
                    </div>
                  </article>
                ))}
              {!(
                (filter !== "native" && assignedRows.length) ||
                (filter !== "assigned" && nativeRows.length)
              ) && (
                <div className="empty-state">
                  {search ? "无匹配技能" : "暂无技能"}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="empty-state">
            <Button icon={Plus} onClick={onAdd}>
              添加 Agent
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
export function AgentModal({
  agent,
  existing,
  busy,
  onClose,
  onSave,
  onDelete,
  pick,
  onOpen,
}: {
  agent: Agent;
  existing: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (agent: Agent) => void;
  onDelete: () => void;
  pick: () => Promise<string | null>;
  onOpen: (path: string) => void;
}) {
  const [value, setValue] = useState(agent),
    [dirs, setDirs] = useState(tags(agent.native_dirs_json)),
    [protectedNames, setProtected] = useState(
      tags(agent.protected_names_json).join(", "),
    );
  return (
    <Modal title={existing ? "Agent 设置" : "添加 Agent"} onClose={onClose}>
      <div className="form">
        <label className="field">
          <span>Agent ID</span>
          <input
            value={value.id}
            disabled={existing}
            onChange={(e) => setValue({ ...value, id: e.target.value })}
          />
        </label>
        <Field
          label="名称"
          value={value.name}
          onChange={(name) => setValue({ ...value, name })}
        />
        <div className="field">
          <span>图标</span>
          <div className="icon-options">
            <button
              aria-label="首字母图标"
              aria-pressed={!value.icon}
              onClick={() => setValue({ ...value, icon: "" })}
            >
              <AgentIcon agent={{ name: value.name || "A", icon: "" }} />
            </button>
            {Object.entries(iconOptions).map(([id, Icon]) => (
              <button
                key={id}
                aria-label={"图标 " + id}
                aria-pressed={value.icon === id}
                onClick={() => setValue({ ...value, icon: id })}
              >
                <Icon size={20} />
              </button>
            ))}
          </div>
        </div>
        <label className="field">
          <span>分配目录</span>
          <div className="input-row">
            <input
              aria-label="分配目录"
              value={value.target_dir}
              onChange={(e) =>
                setValue({ ...value, target_dir: e.target.value })
              }
            />
            <Button
              icon={FolderOpen}
              onClick={() => {
                void pick()
                  .then((path) => {
                    if (path)
                      setValue((previous) => ({
                        ...previous,
                        target_dir: path,
                      }));
                  })
                  .catch(() => {});
              }}
            >
              选择目录
            </Button>
            {value.target_dir && (
              <Button
                icon={FolderOpen}
                onClick={() => onOpen(value.target_dir)}
              >
                打开目录
              </Button>
            )}
          </div>
        </label>
        <div className="field">
          <span>原生目录</span>
          {dirs.map((dir, i) => (
            <div className="input-row" key={i}>
              <input
                aria-label={"原生目录 " + (i + 1)}
                value={dir}
                onChange={(e) =>
                  setDirs(dirs.map((d, j) => (j === i ? e.target.value : d)))
                }
              />
              <Button
                icon={FolderOpen}
                aria-label={"选择原生目录 " + (i + 1)}
                onClick={() => {
                  void pick()
                    .then((path) => {
                      if (path)
                        setDirs((previous) =>
                          previous.map((d, j) => (j === i ? path : d)),
                        );
                    })
                    .catch(() => {});
                }}
              >
                选择
              </Button>
              {dir && (
                <Button
                  icon={FolderOpen}
                  aria-label={"打开原生目录 " + (i + 1)}
                  onClick={() => onOpen(dir)}
                >
                  打开
                </Button>
              )}
              <Button
                icon={X}
                aria-label={"移除原生目录 " + (i + 1)}
                onClick={() => setDirs(dirs.filter((_, j) => i !== j))}
              >
                移除
              </Button>
            </div>
          ))}
          <Button icon={Plus} onClick={() => setDirs([...dirs, ""])}>
            添加目录
          </Button>
        </div>
        <Field
          label="保护名称"
          value={protectedNames}
          onChange={setProtected}
        />
      </div>
      <footer>
        {existing && (
          <Button
            icon={Trash2}
            variant="danger"
            disabled={busy}
            onClick={onDelete}
          >
            删除 Agent
          </Button>
        )}
        <Button onClick={onClose}>取消</Button>
        <Button
          icon={Save}
          variant="primary"
          disabled={busy || !value.id.trim() || !value.name.trim()}
          onClick={() =>
            onSave({
              ...value,
              native_dirs_json: JSON.stringify(
                dirs.map((d) => d.trim()).filter(Boolean),
              ),
              protected_names_json: JSON.stringify(
                protectedNames
                  .split(/[,，]/)
                  .map((s) => s.trim())
                  .filter(Boolean),
              ),
            })
          }
        >
          保存
        </Button>
      </footer>
    </Modal>
  );
}
export function AssignModal({
  agent,
  data,
  busy,
  onClose,
  onAssign,
}: {
  agent: Agent;
  data: Snapshot;
  busy: boolean;
  onClose: () => void;
  onAssign: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState(""),
    [selected, setSelected] = useState<Set<string>>(new Set());
  const assigned = data.assignments
    .filter((a) => a.agent_id === agent.id)
    .map((a) => a.skill_id);
  const protectedNames = tags(agent.protected_names_json);
  const eligible = [...selected].filter(
    (id) =>
      !assigned.includes(id) &&
      !protectedNames.includes(id) &&
      data.skills.some((s) => s.id === id),
  );
  return (
    <Modal title={"分配技能 · " + agent.name} onClose={onClose}>
      <div className="assignment-search">
        <SearchBox value={search} onChange={setSearch} label="搜索主库技能" />
      </div>
      <div className="assignment-options">
        {data.skills
          .filter((s) => matchesSkill(s, search))
          .map((s) => (
            <label key={s.id}>
              <input
                type="checkbox"
                disabled={
                  busy ||
                  assigned.includes(s.id) ||
                  protectedNames.includes(s.id)
                }
                checked={assigned.includes(s.id) || eligible.includes(s.id)}
                onChange={() =>
                  setSelected((previous) => {
                    const next = new Set(previous);
                    next.has(s.id) ? next.delete(s.id) : next.add(s.id);
                    return next;
                  })
                }
              />
              <span>
                <strong>{s.id}</strong>
                {s.title_zh && s.title_zh !== s.id && <span>{s.title_zh}</span>}
              </span>
              {assigned.includes(s.id) ? (
                <span className="status-label">已分配</span>
              ) : (
                protectedNames.includes(s.id) && (
                  <span className="status-label native">受保护</span>
                )
              )}
            </label>
          ))}
        {!data.skills.some((s) => matchesSkill(s, search)) && (
          <div className="empty-state">无匹配技能</div>
        )}
      </div>
      <footer>
        <output>影响 {eligible.length} 项</output>
        <Button onClick={onClose}>取消</Button>
        <Button
          icon={Check}
          variant="primary"
          disabled={busy || !eligible.length}
          onClick={() => onAssign(eligible)}
        >
          确认分配
        </Button>
      </footer>
    </Modal>
  );
}
export function NativeModal({
  item,
  busy,
  onClose,
  onSave,
}: {
  item: NativeSkill;
  busy: boolean;
  onClose: () => void;
  onSave: (value: {
    title_zh: string;
    tags_json: string;
    note: string;
  }) => void;
}) {
  const [text, setText] = useState(tags(item.tags_json).join(", ")),
    [note, setNote] = useState(item.note);
  return (
    <Modal title={item.skill_name} onClose={onClose}>
      <div className="form">
        <Field label="标签" value={text} onChange={setText} />
        <Field label="备注" value={note} onChange={setNote} area />
      </div>
      <footer>
        <Button
          icon={Save}
          variant="primary"
          disabled={busy}
          onClick={() =>
            onSave({
              title_zh: item.title_zh,
              tags_json: JSON.stringify([
                ...new Set(
                  text
                    .split(/[,，]/)
                    .map((s) => s.trim())
                    .filter(Boolean),
                ),
              ]),
              note,
            })
          }
        >
          保存
        </Button>
      </footer>
    </Modal>
  );
}
