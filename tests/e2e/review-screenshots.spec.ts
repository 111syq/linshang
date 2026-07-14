import path from "node:path";
import { expect, test } from "@playwright/test";

const reviewDir = path.join(process.cwd(), "docs", "review");

async function login(page: import("@playwright/test").Page, username: string, expectedPath: string) {
  await page.goto("/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill("Linshang@2026");
  await page.getByRole("button", { name: "登录" }).click();
  await page.waitForURL(`**${expectedPath}`);
}

test("generate role review screenshots @screenshots", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await expect(page.getByText("临商银行“十五五”战略规划任务管理平台")).toBeVisible();
  await page.screenshot({ path: path.join(reviewDir, "role-01-login.png"), fullPage: true });

  await login(page, "strategy", "/strategy/dashboard");
  await expect(page.getByText("战略管理部门驾驶舱")).toBeVisible();
  await page.screenshot({ path: path.join(reviewDir, "role-02-strategy-dashboard.png"), fullPage: true });

  await page.goto("/strategy/kpis");
  await expect(page.getByText("考核指标中心")).toBeVisible();
  await page.screenshot({ path: path.join(reviewDir, "role-03-strategy-incomplete-kpis.png"), fullPage: true });

  await page.goto("/strategy/reporting-monitor");
  await expect(page.getByText("部门填报监控")).toBeVisible();
  await page.screenshot({ path: path.join(reviewDir, "role-04-reporting-monitor.png"), fullPage: true });

  await page.goto("/strategy/progress-reviews");
  await expect(page.getByText("进度审核")).toBeVisible();
  await page.screenshot({ path: path.join(reviewDir, "role-05-progress-review.png"), fullPage: true });

  await page.getByRole("button", { name: "退出登录" }).click();
  await page.waitForURL("**/login");
  await login(page, "dept_company", "/department/lead-tasks");
  await expect(page.getByText("由我牵头")).toBeVisible();
  await page.screenshot({ path: path.join(reviewDir, "role-06-department-lead-tasks.png"), fullPage: true });

  await page.getByRole("link", { name: /填报进度/ }).first().click();
  await page.waitForURL("**/progress/new");
  await expect(page.getByText("任务进度填报")).toBeVisible();
  await page.screenshot({ path: path.join(reviewDir, "role-07-progress-form.png"), fullPage: true });

  await page.getByLabel("本期完成情况").fill("截图验收：保存草稿内容。");
  await page.getByRole("button", { name: /保存草稿/ }).click();
  await expect(page.getByText("草稿已保存")).toBeVisible();
  await page.screenshot({ path: path.join(reviewDir, "role-08-progress-draft.png"), fullPage: true });

  await page.goto("/department/progress/returned");
  await expect(page.getByText("进度填报中心")).toBeVisible();
  await page.screenshot({ path: path.join(reviewDir, "role-09-progress-returned.png"), fullPage: true });

  await page.getByRole("button", { name: "退出登录" }).click();
  await page.waitForURL("**/login");
  await login(page, "leader", "/leader/overview");
  await expect(page.getByText("战略执行总览")).toBeVisible();
  await page.screenshot({ path: path.join(reviewDir, "role-10-leader-overview.png"), fullPage: true });

  await page.getByRole("button", { name: "退出登录" }).click();
  await page.waitForURL("**/login");
  await login(page, "dept_digital", "/department/collaboration");
  await expect(page.getByText("我的协同任务")).toBeVisible();
  await page.screenshot({ path: path.join(reviewDir, "role-11-collaboration-view.png"), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/department/collaboration");
  await expect(page.getByText("我的协同任务")).toBeVisible();
  await page.screenshot({ path: path.join(reviewDir, "role-12-mobile-department.png"), fullPage: true });
});
