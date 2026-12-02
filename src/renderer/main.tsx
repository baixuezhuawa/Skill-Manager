import React, { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Library,
  Bot,
  RefreshCw,
  FolderOpen,
  Plus,
  ChevronDown,
  ChevronRight,
  X,
  Check,
  Layers,
  LayoutList,
  Download,
  ArrowDownToLine,
  Undo2,
  FileDiff,
  Trash2,
} from "lucide-react";
import type {
  Agent,
  Skill,
  NativeSkill,
  Snapshot,
  SyncDiff,
} from "../core/types";
import type { Commands } from "../shared/api";
import {
  AgentIcon,
  Button,
  ErrorNotice,
  Modal,
  SearchBox,
  join,
  tags,
  matchesSkill,
} from "./ui";
import { SkillDetail, type SkillDraft } from "./detail";
import { AgentsView, AgentModal, AssignModal, NativeModal } from "./agents";
import "./style.css";

const api = window.skillManager;
const navigation = [
  { name: "技能库", icon: Library },
  { name: "Agents", icon: Bot },
  { name: "同步差异", icon: RefreshCw },
];
const reads = new Set([
  "snapshot",
  "scan",
  "native",
  "preview",
  "pickFolder",
  "openPath",
  "openExternal",
]);
function App() {
  const [view, setView] = useState(0);
  const [data, setData] = useState<Snapshot>({
    skills: [],
    sources: [],
    agents: [],
    assignments: [],
    root: "",
  });
  const [native, setNative] = useState<NativeSkill[]>([]),
    [diffs, setDiffs] = useState<SyncDiff[]>([]);
  const [search, setSearch] = useState(""),
    [tag, setTag] = useState(""),
    [grouped, setGrouped] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState(""),
    [drafts, setDrafts] = useState<Record<string, SkillDraft>>({});
  const [selectedAgent, setSelectedAgent] = useState(""),
    [agentEdit, setAgentEdit] = useState<Agent | null>(null);
  const [assignAgent, setAssignAgent] = useState<Agent | null>(null),
    [nativeEdit, setNativeEdit] = useState<NativeSkill | null>(null);
  const [batch, setBatch] = useState<{
    sourceId: string;
    label: string;
  } | null>(null);
  const [preview, setPreview] = useState<{
      title: string;
      text: string;
    } | null>(null),
    [diffEdit, setDiffEdit] = useState<SyncDiff | null>(null);
  const [confirm, setConfirm] = useState<{
    title: string;
    action: () => Promise<unknown>;
  } | null>(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [narrow, setNarrow] = useState(
    () => window.matchMedia("(max-width: 1349px)").matches,
  );
  const refresh = useCallback(async () => {
    setData(await api.invoke("snapshot"));
  }, []);
  useEffect(() => {
    void refresh().catch((e) => setError(String(e)));
    return api.onChanged(() => {
      void refresh().catch((e) => setError(String(e)));
    });
  }, [refresh]);
  useEffect(() => {
    let active = true;
    if (view === 1)
      void api
        .invoke("native")
        .then((rows) => {
          if (active) setNative(rows);
        })
        .catch((e) => {
          if (active) setError(String(e));
        });
    if (view === 2)
      void api
        .invoke("scan")
        .then((rows) => {
          if (active) setDiffs(rows);
        })
        .catch((e) => {
          if (active) setError(String(e));
        });
    return () => {
      active = false;
    };
  }, [view, data]);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1349px)");
    const change = () => setNarrow(media.matches);
    media.addEventListener("change", change);
    change();
    return () => media.removeEventListener("change", change);
  }, []);
  async function run<K extends keyof Commands>(
    action: K,
    ...args: Commands[K]["args"]
  ): Promise<Commands[K]["result"]> {
    setBusy(true);
    setError("");
    try {
      return await api.invoke(action, ...args);
    } catch (e) {
      setError(String(e));
      throw e;
    } finally {
      if (!reads.has(action)) await refresh().catch((e) => setError(String(e)));
      setBusy(false);
    }
  }
  // run records the failure; event handlers retain their current UI on rejection.
  const perform = (action: () => Promise<unknown>) => {
    void action().catch(() => {});
  };
  const open = (path: string) => perform(() => run("openPath", path));
  const showPreview = (path: string, title: string) =>
    perform(async () =>
      setPreview({ title, text: await run("preview", path) }),
    );
  const assigned = (skillId: string, agentId: string) =>
    data.assignments.some(
      (a) => a.skill_id === skillId && a.agent_id === agentId,
    );
  const selectSkill = (skill: Skill) => setSelected(skill.id);
  const selectedSkill = data.skills.find((s) => s.id === selected);
  const clearDraft = (id: string) =>
    setDrafts((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  const changeView = (next: number) => {
    setView(next);
    setSelected("");
  };
  const addAgent = () =>
    setAgentEdit({
      id: "",
      name: "",
      icon: "",
      target_dir: "",
      native_dirs_json: "[]",
      protected_names_json: "[]",
      sort_order: data.agents.length,
    });
  const filtered = data.skills.filter((s) => {
    const source = data.sources.find((source) => source.id === s.source_id);
    return (
      (matchesSkill(s, search) ||
        [s.source_id, s.source_url, source?.label, source?.url]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase())) &&
      (!tag || tags(s.tags_json).includes(tag))
    );
  });
  const groupIds = new Set(
    data.skills
      .map((s) => s.source_id)
      .filter(
        (id) => id && data.skills.filter((s) => s.source_id === id).length >= 2,
      ),
  );
  const groups = [
    ...new Set(
      filtered.map((s) =>
        grouped && groupIds.has(s.source_id) ? s.source_id : "@" + s.id,
      ),
    ),
  ];
  const modalOpen = !!(
    agentEdit ||
    assignAgent ||
    nativeEdit ||
    batch ||
    preview ||
    diffEdit ||
    confirm
  );
  const detailModal = !!selectedSkill && narrow && !modalOpen;
  function matrixRow(skill: Skill) {
    return (
      <tr
        key={skill.id}
        className={selected === skill.id ? "selected-row" : ""}
      >
        <th scope="row">
          <button
            className="matrix-skill"
            aria-pressed={selected === skill.id}
            onClick={() => selectSkill(skill)}
          >
            <strong>{skill.id}</strong>
            {skill.title_zh && skill.title_zh !== skill.id && (
              <span>{skill.title_zh}</span>
            )}
            <span className="matrix-tags">
              {tags(skill.tags_json).join(" · ")}
            </span>
          </button>
        </th>
        {data.agents.map((agent) => {
          const checked = assigned(skill.id, agent.id),
            protectedName = tags(agent.protected_names_json).includes(skill.id);
          const reason = !agent.target_dir
            ? "未设置分配目录"
            : protectedName
              ? "受保护"
              : "";
          return (
            <td key={agent.id}>
              <button
                role="checkbox"
                aria-checked={checked}
                aria-label={`${skill.id} · ${agent.name} · ${checked ? "已分配" : "未分配"}${reason ? " · " + reason : ""}`}
                title={reason || (checked ? "撤回" : "分配")}
                disabled={busy || !!reason}
                className={"assignment-cell " + (checked ? "assigned" : "")}
                onClick={() =>
                  perform(() => run("assign", skill.id, agent.id, !checked))
                }
              >
                <span className="checkmark">
                  {checked && <Check size={16} />}
                </span>
              </button>
            </td>
          );
        })}
      </tr>
    );
  }
  return (
    <div className="app">
      <div className="workspace" inert={modalOpen || detailModal}>
        <aside className="navigation">
          <div className="brand">
            <Library size={24} />
            <span>Skill-Manager</span>
          </div>
          <nav aria-label="主导航">
            {navigation.map((item, i) => (
              <button
                key={item.name}
                className={view === i ? "selected" : ""}
                aria-current={view === i ? "page" : undefined}
                onClick={() => changeView(i)}
              >
                <item.icon size={18} />
                <span>{item.name}</span>
                {i === 0 && <span className="count">{data.skills.length}</span>}
              </button>
            ))}
          </nav>
          <button
            className="root-link"
            disabled={!data.root}
            onClick={() => open(data.root)}
          >
            <FolderOpen size={16} />
            打开主库
          </button>
        </aside>
        <main aria-label={navigation[view].name}>
          {view === 0 && (
            <div className="toolbar library-toolbar">
              <SearchBox value={search} onChange={setSearch} />
              <select
                aria-label="标签筛选"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
              >
                <option value="">全部标签</option>
                {[...new Set(data.skills.flatMap((s) => tags(s.tags_json)))]
                  .sort()
                  .map((t) => (
                    <option key={t}>{t}</option>
                  ))}
              </select>
              <div className="segmented" aria-label="显示方式">
                <Button
                  icon={Layers}
                  aria-pressed={grouped}
                  variant={grouped ? "chosen" : ""}
                  onClick={() => setGrouped(true)}
                >
                  分组
                </Button>
                <Button
                  icon={LayoutList}
                  aria-pressed={!grouped}
                  variant={!grouped ? "chosen" : ""}
                  onClick={() => setGrouped(false)}
                >
                  平铺
                </Button>
              </div>
              <Button
                icon={RefreshCw}
                variant="scan"
                disabled={busy}
                onClick={() => changeView(2)}
              >
                同步扫描
              </Button>
            </div>
          )}
          {view === 2 && (
            <div className="toolbar sync-toolbar">
              <Button
                icon={RefreshCw}
                disabled={busy}
                onClick={() => perform(async () => setDiffs(await run("scan")))}
              >
                重新扫描
              </Button>
            </div>
          )}
          {view === 0 && (
            <div className="library-layout">
              <div
                className="matrix-scroll"
                tabIndex={0}
                role="region"
                aria-label="技能分配矩阵"
              >
                <table
                  className="matrix"
                  style={{ width: 304 + data.agents.length * 88 }}
                >
                  <caption className="sr-only">技能分配矩阵</caption>
                  <colgroup>
                    <col style={{ width: 304 }} />
                    {data.agents.map((a) => (
                      <col key={a.id} style={{ width: 88 }} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">
                        Skill <span className="count">{filtered.length}</span>
                      </th>
                      {data.agents.map((a) => (
                        <th scope="col" key={a.id}>
                          <button
                            className="agent-colhead"
                            aria-label={a.name}
                            title={a.name}
                          >
                            <AgentIcon agent={a} />
                            <span className="column-tooltip" role="tooltip">
                              {a.name}
                            </span>
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((group) => {
                      if (group.startsWith("@"))
                        return matrixRow(
                          filtered.find((s) => "@" + s.id === group)!,
                        );
                      const all = data.skills.filter(
                          (s) => s.source_id === group,
                        ),
                        visible = filtered.filter((s) => s.source_id === group),
                        label =
                          data.sources.find((s) => s.id === group)?.label ||
                          group;
                      return (
                        <React.Fragment key={group}>
                          <tr className="group-row">
                            <th scope="row">
                              <div className="group-name">
                                <button
                                  aria-expanded={expanded.has(group)}
                                  aria-label={"来源分组 " + label}
                                  onClick={() =>
                                    setExpanded((previous) => {
                                      const next = new Set(previous);
                                      next.has(group)
                                        ? next.delete(group)
                                        : next.add(group);
                                      return next;
                                    })
                                  }
                                >
                                  {expanded.has(group) ? (
                                    <ChevronDown size={16} />
                                  ) : (
                                    <ChevronRight size={16} />
                                  )}
                                  <span>{label}</span>
                                  <span className="count">{all.length}</span>
                                </button>
                                <Button
                                  icon={Plus}
                                  aria-label={"批量分配 " + label}
                                  onClick={() =>
                                    setBatch({ sourceId: group, label })
                                  }
                                >
                                  批量分配
                                </Button>
                              </div>
                            </th>
                            {data.agents.map((a) => (
                              <td key={a.id}>
                                <span
                                  className="group-count"
                                  aria-label={`${label} · ${a.name} · 已分配 ${all.filter((s) => assigned(s.id, a.id)).length} / ${all.length}`}
                                >
                                  {
                                    all.filter((s) => assigned(s.id, a.id))
                                      .length
                                  }
                                  /{all.length}
                                </span>
                              </td>
                            ))}
                          </tr>
                          {expanded.has(group) && visible.map(matrixRow)}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
                {filtered.length === 0 && (
                  <div className="empty-state">
                    {search || tag ? "无匹配技能" : "暂无技能"}
                  </div>
                )}
              </div>
            </div>
          )}
          {view === 1 && (
            <AgentsView
              data={data}
              native={native}
              selected={selectedAgent}
              busy={busy}
              onSelect={setSelectedAgent}
              onAdd={addAgent}
              onImport={setAgentEdit}
              onEdit={setAgentEdit}
              onAssign={setAssignAgent}
              onUnassign={(s, a) =>
                perform(() => run("assign", s.id, a.id, false))
              }
              onDetail={selectSkill}
              onNative={setNativeEdit}
              onPreview={(n) =>
                showPreview(join(n.path, "SKILL.md"), n.skill_name)
              }
              onOpen={open}
              onError={setError}
            />
          )}
          {view === 2 && (
            <div className="diff-scroll">
              {(
                ["external_new", "modified", "missing", "scatter"] as const
              ).map((kind, i) => {
                const rows = diffs.filter((d) => d.kind === kind);
                return (
                  rows.length > 0 && (
                    <section className="diff-group" key={kind}>
                      <h2>
                        {
                          ["外部新技能", "副本有修改", "副本缺失", "散落残留"][
                            i
                          ]
                        }
                        <span className="count">{rows.length}</span>
                      </h2>
                      {rows.map((d) => (
                        <article className="diff-row" key={d.path}>
                          <div>
                            <strong>{d.skill_id}</strong>
                            {d.agent_id && (
                              <span className="status-label">
                                {
                                  data.agents.find((a) => a.id === d.agent_id)
                                    ?.name
                                }
                              </span>
                            )}
                            <div className="path">{d.path}</div>
                          </div>
                          <div className="row-actions">
                            {kind === "external_new" && (
                              <Button
                                icon={Download}
                                disabled={busy}
                                onClick={() =>
                                  perform(() =>
                                    run("adopt", d.agent_id, d.skill_id),
                                  )
                                }
                              >
                                收编入库
                              </Button>
                            )}
                            {kind === "modified" && (
                              <>
                                <Button
                                  icon={FileDiff}
                                  onClick={() => setDiffEdit(d)}
                                >
                                  查看差异
                                </Button>
                                <Button
                                  icon={ArrowDownToLine}
                                  disabled={busy}
                                  onClick={() =>
                                    setConfirm({
                                      title: "拉回主库 · " + d.skill_id,
                                      action: () =>
                                        run("pull", d.skill_id, d.agent_id),
                                    })
                                  }
                                >
                                  拉回主库
                                </Button>
                                <Button
                                  icon={Undo2}
                                  disabled={busy}
                                  onClick={() =>
                                    setConfirm({
                                      title: "主库还原 · " + d.skill_id,
                                      action: () =>
                                        run("restore", d.skill_id, d.agent_id),
                                    })
                                  }
                                >
                                  主库还原
                                </Button>
                              </>
                            )}
                            {kind === "missing" && (
                              <>
                                <Button
                                  icon={Plus}
                                  disabled={busy}
                                  onClick={() =>
                                    perform(() =>
                                      run("restore", d.skill_id, d.agent_id),
                                    )
                                  }
                                >
                                  补齐副本
                                </Button>
                                <Button
                                  icon={X}
                                  disabled={busy}
                                  onClick={() =>
                                    perform(() =>
                                      run(
                                        "assign",
                                        d.skill_id,
                                        d.agent_id,
                                        false,
                                      ),
                                    )
                                  }
                                >
                                  取消分配
                                </Button>
                              </>
                            )}
                            {kind === "scatter" && (
                              <>
                                <Button
                                  icon={Download}
                                  disabled={busy}
                                  onClick={() =>
                                    perform(() =>
                                      run("adoptScatter", d.skill_id),
                                    )
                                  }
                                >
                                  收编并清理
                                </Button>
                                <Button
                                  icon={Trash2}
                                  disabled={busy}
                                  onClick={() =>
                                    setConfirm({
                                      title: "直接清理 · " + d.skill_id,
                                      action: () =>
                                        run("cleanScatter", d.skill_id),
                                    })
                                  }
                                >
                                  直接清理
                                </Button>
                              </>
                            )}
                            <Button
                              icon={FolderOpen}
                              onClick={() => open(d.path)}
                            >
                              打开目录
                            </Button>
                          </div>
                        </article>
                      ))}
                    </section>
                  )
                );
              })}
              {!diffs.length && <div className="empty-state">无同步差异</div>}
            </div>
          )}
        </main>
      </div>
      {selectedSkill && (
        <div
          className={"detail-container " + (!narrow ? "docked" : "")}
          inert={modalOpen}
        >
          <SkillDetail
            key={selectedSkill.id}
            skill={selectedSkill}
            data={data}
            draft={drafts[selectedSkill.id]}
            narrow={narrow}
            busy={busy}
            onDraft={(draft) =>
              setDrafts((previous) => ({
                ...previous,
                [selectedSkill.id]: draft,
              }))
            }
            onCancel={() => clearDraft(selectedSkill.id)}
            onSave={(input) =>
              perform(async () => {
                await run("updateSkill", selectedSkill.id, input);
                clearDraft(selectedSkill.id);
              })
            }
            onTags={(value) =>
              perform(() =>
                run("updateSkill", selectedSkill.id, { tags: value }),
              )
            }
            onClose={() => setSelected("")}
            onDelete={() =>
              setConfirm({
                title: "删除技能 · " + selectedSkill.id,
                action: async () => {
                  await run("deleteSkill", selectedSkill.id);
                  clearDraft(selectedSkill.id);
                  setSelected("");
                },
              })
            }
            onPreview={() =>
              showPreview(
                join(data.root, "skills", selectedSkill.id, "SKILL.md"),
                selectedSkill.id,
              )
            }
            onOpen={() => open(join(data.root, "skills", selectedSkill.id))}
            onSource={(url) => perform(() => run("openExternal", url))}
          />
        </div>
      )}
      {agentEdit && (
        <AgentModal
          agent={agentEdit}
          existing={data.agents.some((a) => a.id === agentEdit.id)}
          busy={busy}
          onClose={() => setAgentEdit(null)}
          onSave={(a) =>
            perform(async () => {
              await run("saveAgent", a);
              setAgentEdit(null);
              setSelectedAgent(a.id);
            })
          }
          onDelete={() =>
            setConfirm({
              title: "删除 Agent · " + agentEdit.name,
              action: async () => {
                await run("deleteAgent", agentEdit.id);
                setAgentEdit(null);
              },
            })
          }
          pick={() => run("pickFolder")}
          onOpen={open}
        />
      )}
      {assignAgent && (
        <AssignModal
          agent={assignAgent}
          data={data}
          busy={busy}
          onClose={() => setAssignAgent(null)}
          onAssign={(ids) =>
            perform(async () => {
              await run("assignMany", ids, assignAgent.id, true);
              setAssignAgent(null);
            })
          }
        />
      )}
      {nativeEdit && (
        <NativeModal
          item={nativeEdit}
          busy={busy}
          onClose={() => setNativeEdit(null)}
          onSave={(input) =>
            perform(async () => {
              await run(
                "saveNative",
                nativeEdit.agent_id,
                nativeEdit.skill_name,
                input,
              );
              setNativeEdit(null);
            })
          }
        />
      )}
      {batch && (
        <BatchModal
          sourceId={batch.sourceId}
          label={batch.label}
          data={data}
          busy={busy}
          onClose={() => setBatch(null)}
          onApply={(agentId, enabled) =>
            perform(async () => {
              await run("assignGroup", batch.sourceId, agentId, enabled);
              setBatch(null);
            })
          }
        />
      )}
      {preview && (
        <Modal title={preview.title} wide onClose={() => setPreview(null)}>
          <pre className="preview">{preview.text}</pre>
        </Modal>
      )}
      {diffEdit && (
        <Modal title={diffEdit.skill_id} wide onClose={() => setDiffEdit(null)}>
          <div className="diff-files">
            {diffEdit.files.map((f) => (
              <section key={f.path}>
                <h3>
                  <span className={"file-kind " + f.kind}>
                    {
                      { added: "新增", removed: "删除", changed: "修改" }[
                        f.kind
                      ]
                    }
                  </span>
                  {f.path}
                </h3>
                {f.text && (
                  <pre>
                    {f.text.split("\n").map((line, i) => (
                      <div
                        key={i}
                        className={
                          line.startsWith("+")
                            ? "line-add"
                            : line.startsWith("-")
                              ? "line-remove"
                              : ""
                        }
                      >
                        {line}
                      </div>
                    ))}
                  </pre>
                )}
              </section>
            ))}
          </div>
        </Modal>
      )}
      {confirm && (
        <Modal title={confirm.title} onClose={() => setConfirm(null)}>
          <footer>
            <Button onClick={() => setConfirm(null)}>取消</Button>
            <Button
              icon={Check}
              variant="primary"
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  await confirm.action();
                  setConfirm(null);
                })
              }
            >
              确认
            </Button>
          </footer>
        </Modal>
      )}
      <ErrorNotice message={error} onClose={() => setError("")} />
    </div>
  );
}
function BatchModal({
  sourceId,
  label,
  data,
  busy,
  onClose,
  onApply,
}: {
  sourceId: string;
  label: string;
  data: Snapshot;
  busy: boolean;
  onClose: () => void;
  onApply: (agentId: string, enabled: boolean) => void;
}) {
  const agents = data.agents.filter((a) => a.target_dir),
    [agentId, setAgentId] = useState(agents[0]?.id ?? ""),
    [enabled, setEnabled] = useState(true);
  const skills = data.skills.filter((s) => s.source_id === sourceId);
  const agent = agents.find((a) => a.id === agentId);
  const count = skills.filter(
    (s) =>
      data.assignments.some(
        (a) => a.skill_id === s.id && a.agent_id === agentId,
      ) !== enabled,
  ).length;
  const protectedCount = agent
    ? skills.filter(
        (s) =>
          tags(agent.protected_names_json).includes(s.id) &&
          data.assignments.some(
            (a) => a.skill_id === s.id && a.agent_id === agentId,
          ) !== enabled,
      ).length
    : 0;
  return (
    <Modal title={"批量分配 · " + label} onClose={onClose}>
      <div className="form">
        <label className="field">
          <span>Agent</span>
          <select
            aria-label="批量目标 Agent"
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>操作</span>
          <select
            aria-label="批量操作"
            value={String(enabled)}
            onChange={(e) => setEnabled(e.target.value === "true")}
          >
            <option value="true">分配</option>
            <option value="false">撤回</option>
          </select>
        </label>
        <output className="impact-count">
          影响 {count} 项 / 组内 {skills.length} 项
        </output>
        {protectedCount > 0 && (
          <div role="alert" className="error">
            包含 {protectedCount} 个受保护名称
          </div>
        )}
      </div>
      <footer>
        <Button onClick={onClose}>取消</Button>
        <Button
          icon={Check}
          variant="primary"
          disabled={busy || !agent || !count || protectedCount > 0}
          onClick={() => onApply(agentId, enabled)}
        >
          确认{enabled ? "分配" : "撤回"}
        </Button>
      </footer>
    </Modal>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
