import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  test as base,
  expect,
  _electron,
  type ElectronApplication,
  type Page,
} from "@playwright/test";
import { SkillManagerCore } from "../src/core/sync-engine";

const test = base.extend<{
  desktop: { app: ElectronApplication; page: Page; temp: string; root: string };
}>({
  desktop: async ({}, use) => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "skill-manager-ui-"));
    const root = path.join(temp, "home"),
      scatter = path.join(temp, "scatter");
    const core = new SkillManagerCore(root, scatter);
    for (const [id, name, icon] of [
      ["alpha", "Alpha Agent", "terminal"],
      ["blocked", "Blocked Agent", "code"],
      ...Array.from({ length: 7 }, (_, i) => [
        "agent-" + i,
        "Agent " + i,
        "bot",
      ]),
    ]) {
      core.saveAgent({
        id,
        name,
        icon,
        target_dir: path.join(temp, id),
        native_dirs_json:
          id === "alpha" ? JSON.stringify([path.join(temp, "native")]) : "[]",
        protected_names_json: '["builtin"]',
        sort_order: core.agents().length,
      });
    }
    fs.writeFileSync(path.join(temp, "blocked"), "not a directory");
    for (const id of [
      "sample",
      "second",
      "solo",
      "builtin",
      ...Array.from({ length: 18 }, (_, i) => "extra-" + i),
    ]) {
      const dir = path.join(temp, "download", id);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, "SKILL.md"),
        "---\nname: " +
          id +
          "\ndescription: Example skill\n---\nOriginal document\n",
      );
      core.upsert(dir, {
        title_zh: id === "sample" ? "示例技能" : id,
        summary_zh: "测试简介 " + id,
        tags: id === "second" ? ["复用"] : ["开发"],
        source_id: ["sample", "second"].includes(id) ? "suite" : "",
        source_label: "示例来源",
        source_url: "https://github.com/example/skills",
      });
    }
    const native = path.join(temp, "native", "native-example");
    fs.mkdirSync(native, { recursive: true });
    fs.writeFileSync(
      path.join(native, "SKILL.md"),
      "---\nname: native-example\ndescription: Native read only\n---\nNative original",
    );
    core.close();
    const { ELECTRON_RUN_AS_NODE, ...env } = process.env;
    const app = await _electron.launch({
      args: [path.resolve("dist-electron/main.cjs")],
      env: { ...env, ALL_SKILL_HOME: root, ALL_SKILL_SCATTER_DIR: scatter },
      timeout: 30000,
    });
    try {
      const page = await app.firstWindow();
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].setSize(1540, 920),
      );
      await expect
        .poll(() => page.evaluate(() => window.innerWidth))
        .toBeGreaterThanOrEqual(1350);
      await expect(
        page.getByRole("button", { name: "来源分组 示例来源" }),
      ).toBeVisible();
      await use({ app, page, temp, root });
    } finally {
      await app.close();
      fs.rmSync(temp, { recursive: true, force: true });
    }
  },
});

async function expand(page: Page) {
  await page.getByRole("button", { name: "来源分组 示例来源" }).click();
}
async function skillButton(page: Page, id: string) {
  return page.locator(".matrix-skill").filter({
    has: page.locator("strong", { hasText: new RegExp("^" + id + "$") }),
  });
}

test("matrix assigns real copies, retains failed state, and keeps headers fixed", async ({
  desktop,
}, testInfo) => {
  const { page, temp } = desktop;
  await expect(page.getByRole("navigation")).toContainText("Agents");
  await expect(page.getByRole("navigation")).not.toContainText("平台目录");
  await expand(page);
  const cell = page.getByRole("checkbox", {
    name: "sample · Alpha Agent · 未分配",
    exact: true,
  });
  await cell.focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("checkbox", {
      name: "sample · Alpha Agent · 已分配",
      exact: true,
    }),
  ).toBeChecked();
  expect(
    fs.readFileSync(path.join(temp, "alpha", "sample", "SKILL.md"), "utf8"),
  ).toContain("Original document");
  await page
    .getByRole("checkbox", {
      name: "sample · Blocked Agent · 未分配",
      exact: true,
    })
    .click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(
    page.getByRole("checkbox", {
      name: "sample · Blocked Agent · 未分配",
      exact: true,
    }),
  ).not.toBeChecked();
  await page.getByRole("alert").getByRole("button", { name: "关闭" }).click();
  await expect(
    page.getByRole("checkbox", {
      name: "builtin · Alpha Agent · 未分配 · 受保护",
      exact: true,
    }),
  ).toBeDisabled();
  const scroller = page.getByRole("region", { name: "技能分配矩阵" });
  const before = await page.locator(".matrix thead th").first().boundingBox();
  await scroller.evaluate((el) => {
    el.scrollTop = 600;
    el.scrollLeft = 300;
  });
  const after = await page.locator(".matrix thead th").first().boundingBox();
  expect(Math.abs(after!.x - before!.x)).toBeLessThan(2);
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(2);
  await scroller.evaluate((el) => {
    el.scrollTop = 0;
    el.scrollLeft = 0;
  });
  await (await skillButton(page, "sample")).click();
  await expect(
    page.getByRole("region", { name: "技能详情 sample" }),
  ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("desktop.png") });
  await page
    .getByRole("region", { name: "技能详情 sample" })
    .getByRole("button", { name: "关闭" })
    .click();
  await page
    .getByRole("checkbox", {
      name: "sample · Alpha Agent · 已分配",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("checkbox", {
      name: "sample · Alpha Agent · 未分配",
      exact: true,
    }),
  ).not.toBeChecked();
  expect(fs.existsSync(path.join(temp, "alpha", "sample"))).toBe(false);
});

test("details retain per-skill drafts, save tags immediately, and switch to a narrow drawer", async ({
  desktop,
}, testInfo) => {
  const { page, app, root } = desktop;
  const original = fs.readFileSync(
    path.join(root, "skills", "sample", "SKILL.md"),
    "utf8",
  );
  await expand(page);
  await (await skillButton(page, "sample")).click();
  let detail = page.getByRole("region", { name: "技能详情 sample" });
  await expect(
    detail.getByRole("heading", { name: "依赖", exact: true }),
  ).toHaveCount(0);
  await expect(
    detail.getByRole("heading", { name: "备注", exact: true }),
  ).toHaveCount(0);
  await expect(
    detail.getByRole("button", { name: "example/skills ↗" }),
  ).toBeVisible();
  await detail.getByRole("button", { name: "编辑", exact: true }).click();
  await detail.getByLabel("简介", { exact: true }).fill("保留的草稿");
  await (await skillButton(page, "second")).click();
  await (await skillButton(page, "sample")).click();
  await expect(detail.getByLabel("简介", { exact: true })).toHaveValue(
    "保留的草稿",
  );
  await detail.getByRole("button", { name: "取消", exact: true }).click();
  await expect(detail).toContainText("测试简介 sample");
  await detail.getByRole("button", { name: "添加标签" }).click();
  await detail.getByRole("checkbox", { name: "复用", exact: true }).click();
  await expect(
    detail.getByRole("checkbox", { name: "复用", exact: true }),
  ).toBeChecked();
  await detail.getByRole("textbox", { name: "搜索或创建标签" }).fill("新标签");
  await detail.getByRole("button", { name: "创建「新标签」" }).click();
  await expect(
    detail.getByRole("button", { name: "移除标签 新标签" }),
  ).toBeVisible();
  await detail.getByRole("button", { name: "完成", exact: true }).click();
  await detail.getByRole("button", { name: "移除标签 复用" }).click();
  await expect(
    detail.getByRole("button", { name: "移除标签 复用" }),
  ).toHaveCount(0);
  const snapshot = await page.evaluate(() =>
    window.skillManager.invoke("snapshot"),
  );
  expect(
    JSON.parse(snapshot.skills.find((s) => s.id === "second")!.tags_json),
  ).toEqual(["复用"]);
  await detail.getByRole("button", { name: "编辑", exact: true }).click();
  await detail.getByLabel("简介", { exact: true }).fill("已保存简介");
  await detail.getByRole("button", { name: "保存", exact: true }).click();
  await expect(detail).toContainText("已保存简介");
  expect(
    fs.readFileSync(path.join(root, "skills", "sample", "SKILL.md"), "utf8"),
  ).toBe(original);
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1000, 760),
  );
  detail = page.getByRole("dialog", { name: "技能详情 sample" });
  await expect(detail).toBeVisible();
  await detail.getByRole("button", { name: "预览原文" }).click();
  await expect(
    page.getByRole("dialog", { name: "sample", exact: true }),
  ).toContainText("Original document");
  await page.keyboard.press("Escape");
  await expect(detail).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("narrow.png") });
  await page.keyboard.press("Escape");
  await expect(detail).toHaveCount(0);
  await (await skillButton(page, "sample")).click();
  await expect(
    page.getByRole("dialog", { name: "技能详情 sample" }),
  ).toContainText("已保存简介");
});

test("batch counts only changes, Agents multi-assigns and preserves native files", async ({
  desktop,
}, testInfo) => {
  const { page, temp } = desktop;
  await page
    .getByRole("button", { name: "批量分配 示例来源", exact: true })
    .click();
  const batch = page.getByRole("dialog", { name: "批量分配 · 示例来源" });
  await expect(batch).toContainText("影响 2 项 / 组内 2 项");
  await batch.getByRole("button", { name: "确认分配" }).click();
  await expect(batch).toHaveCount(0);
  await expect(
    page.getByLabel("示例来源 · Alpha Agent · 已分配 2 / 2", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "批量分配 示例来源", exact: true })
    .click();
  await expect(batch).toContainText("影响 0 项 / 组内 2 项");
  await batch.getByLabel("批量操作").selectOption("false");
  await expect(batch).toContainText("影响 2 项 / 组内 2 项");
  await batch.getByRole("button", { name: "确认撤回" }).click();
  await expect(batch).toHaveCount(0);
  await page.getByRole("button", { name: "Agents", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Alpha Agent 0", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "分配技能", exact: true }).click();
  const assign = page.getByRole("dialog", { name: "分配技能 · Alpha Agent" });
  await assign
    .getByRole("checkbox", { name: "sample 示例技能", exact: true })
    .check();
  await assign.getByRole("checkbox", { name: "second", exact: true }).check();
  await expect(assign).toContainText("影响 2 项");
  await assign.getByRole("button", { name: "确认分配" }).click();
  await expect(assign).toHaveCount(0);
  await page.getByLabel("Agent 技能筛选").selectOption("assigned");
  await expect(page.locator(".agent-skill")).toHaveCount(2);
  await page.getByLabel("Agent 技能筛选").selectOption("native");
  await expect(page.locator(".agent-skill")).toHaveCount(1);
  await expect(
    page
      .locator(".agent-skill")
      .getByRole("button", { name: "撤回", exact: true }),
  ).toHaveCount(0);
  const original = fs.readFileSync(
    path.join(temp, "native", "native-example", "SKILL.md"),
    "utf8",
  );
  await page.getByRole("button", { name: "编辑标签" }).click();
  await page
    .getByRole("dialog", { name: "native-example" })
    .getByLabel("备注", { exact: true })
    .fill("原生备注");
  await page
    .getByRole("dialog", { name: "native-example" })
    .getByRole("button", { name: "保存", exact: true })
    .click();
  await expect(page.locator(".agent-skill")).toContainText("原生备注");
  expect(
    fs.readFileSync(
      path.join(temp, "native", "native-example", "SKILL.md"),
      "utf8",
    ),
  ).toBe(original);
  await page.screenshot({ path: testInfo.outputPath("agents.png") });
});

test("Agent settings and config import persist the shared matrix icon", async ({
  desktop,
}) => {
  const { page, temp } = desktop;
  await page.getByRole("button", { name: "Agents", exact: true }).click();
  await page.getByRole("button", { name: "设置", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Agent 设置" });
  await settings.getByLabel("名称", { exact: true }).fill("Alpha Renamed");
  await settings
    .getByRole("button", { name: "图标 sparkles", exact: true })
    .click();
  await settings.getByRole("button", { name: "保存", exact: true }).click();
  await expect(settings).toHaveCount(0);
  const config = path.join(temp, "agent.json");
  fs.writeFileSync(
    config,
    JSON.stringify({
      id: "imported",
      name: "Imported Agent",
      icon: "cpu",
      target_dir: path.join(temp, "imported"),
    }),
  );
  await page
    .getByLabel("导入 Agent 配置", { exact: true })
    .setInputFiles(config);
  const imported = page.getByRole("dialog", { name: "添加 Agent" });
  await expect(imported.getByLabel("名称", { exact: true })).toHaveValue(
    "Imported Agent",
  );
  await imported.getByRole("button", { name: "保存", exact: true }).click();
  await expect(imported).toHaveCount(0);
  await page
    .getByRole("button", { name: "技能库", exact: false })
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Alpha Renamed", exact: true }),
  ).toBeVisible();
  const snapshot = await page.evaluate(() =>
    window.skillManager.invoke("snapshot"),
  );
  expect(snapshot.agents.find((a) => a.id === "alpha")?.icon).toBe("sparkles");
  expect(snapshot.agents.find((a) => a.id === "imported")?.icon).toBe("cpu");
});

test("filters show empty results and settings failures keep the form and error accessible", async ({
  desktop,
}) => {
  const { page, root } = desktop;
  await page
    .getByRole("textbox", { name: "搜索技能", exact: true })
    .fill("no-such-skill");
  await expect(page.getByText("无匹配技能", { exact: true })).toBeVisible();
  await page
    .getByRole("textbox", { name: "搜索技能", exact: true })
    .fill("示例来源");
  await expect(
    page.getByRole("button", { name: "来源分组 示例来源" }),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "搜索技能", exact: true }).fill("");
  await page.getByLabel("标签筛选", { exact: true }).selectOption("复用");
  await expand(page);
  await expect(page.locator(".matrix-skill")).toHaveCount(1);
  await page.getByRole("button", { name: "Agents", exact: true }).click();
  await page.getByRole("button", { name: "设置", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Agent 设置" });
  await settings.getByLabel("分配目录", { exact: true }).fill(root);
  await settings.getByRole("button", { name: "保存", exact: true }).click();
  await expect(settings.getByRole("alert")).toContainText(
    "平台目录不能与主库重叠",
  );
  await expect(settings.getByLabel("分配目录", { exact: true })).toHaveValue(
    root,
  );
  await settings
    .getByRole("alert")
    .getByRole("button", { name: "关闭" })
    .focus();
  await page.keyboard.press("Enter");
  await expect(settings.getByRole("alert")).toHaveCount(0);
  await settings.getByRole("button", { name: "取消", exact: true }).click();
  await expect(settings).toHaveCount(0);
});
