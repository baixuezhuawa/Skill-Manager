import type { Agent } from "../core/types";

// A single imported Agent is reviewed in the settings form before it is saved.
export function parseAgentConfig(text: string, sortOrder: number): Agent {
  const value = JSON.parse(text);
  if (!value || Array.isArray(value) || typeof value !== "object")
    throw new Error("Agent 配置必须是 JSON 对象");
  for (const key of ["id", "name", "target_dir"]) {
    if (typeof value[key] !== "string")
      throw new Error("Agent 配置缺少字符串字段：" + key);
  }
  if (value.icon !== undefined && typeof value.icon !== "string")
    throw new Error("图标必须是字符串");
  for (const key of ["native_dirs_json", "protected_names_json"]) {
    if (value[key] === undefined) value[key] = "[]";
    if (typeof value[key] !== "string")
      throw new Error(key + " 必须是 JSON 字符串");
    const list = JSON.parse(value[key]);
    if (!Array.isArray(list) || list.some((item) => typeof item !== "string"))
      throw new Error(key + " 必须是字符串列表");
  }
  return {
    id: value.id,
    name: value.name,
    icon: value.icon ?? "",
    target_dir: value.target_dir,
    native_dirs_json: value.native_dirs_json,
    protected_names_json: value.protected_names_json,
    sort_order: sortOrder,
  };
}
