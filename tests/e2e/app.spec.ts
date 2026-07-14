import { expect, test } from "@playwright/test";
import { navForRole } from "../../src/lib/roles";

async function login(request: import("@playwright/test").APIRequestContext, username: string) {
  const response = await request.post("/api/auth/login", {
    data: { username, password: "Linshang@2026" }
  });
  expect(response.ok()).toBeTruthy();
  return response.json();
}

test.describe.serial("role based strategy platform APIs", () => {
  test("strategy account lands on strategy dashboard scope", async ({ request }) => {
    const payload = await login(request, "strategy");
    expect(payload.user.roleCode).toBe("STRATEGY_MANAGER");
    expect(navForRole(payload.user.roleCode).map((item) => item.label)).not.toContain("由我牵头");
    const dashboard = await request.get("/api/strategy/dashboard");
    expect(dashboard.ok()).toBeTruthy();
    const data = await dashboard.json();
    expect(data.summary.totalTasks).toBeGreaterThan(0);
    expect(data.incompleteKpis.length).toBeGreaterThan(0);
    const tasks = await request.get("/api/tasks?pageSize=1");
    expect((await tasks.json()).stats).not.toHaveProperty("needReport");
    const reviews = await request.get("/api/strategy/progress-reviews");
    expect(reviews.ok()).toBeTruthy();
  });

  test("department account sees only own lead tasks and cannot enter strategy dashboard", async ({ request }) => {
    const payload = await login(request, "dept_company");
    expect(payload.user.roleCode).toBe("DEPARTMENT_MANAGER");
    const tasks = await request.get("/api/tasks?filter=lead&pageSize=20");
    const data = await tasks.json();
    expect(data.items.length).toBeGreaterThan(0);
    expect(data.items.every((task: { leadDepartment: { name: string } }) => task.leadDepartment.name === "公司业务部")).toBeTruthy();
    const dashboardPage = await request.get("/strategy/dashboard");
    expect(await dashboardPage.text()).toContain("暂无访问权限");
  });

  test("draft, submit, approve and return progress flow", async ({ request }) => {
    await login(request, "dept_company");
    const task = (await (await request.get("/api/tasks?filter=lead&pageSize=1")).json()).items[0];
    const basePercent = Math.min(90, Math.max(task.progressPercent || 0, 30));
    const draft = await request.post(`/api/tasks/${encodeURIComponent(task.code)}/progress`, {
      data: { action: "draft", progressPercent: basePercent + 1, content: "e2e保存草稿", keyResults: "草稿成果", nextPlan: "继续推进", riskLevel: "低" }
    });
    expect(draft.ok()).toBeTruthy();
    const draftBody = await draft.json();
    expect(draftBody.update.status).toBe("草稿");
    const submitted = await request.patch(`/api/progress/${draftBody.update.id}`, {
      data: { action: "submit", progressPercent: basePercent + 2, content: "e2e提交审核", keyResults: "提交成果", nextPlan: "等待审核", riskLevel: "低" }
    });
    expect(submitted.ok()).toBeTruthy();
    expect((await submitted.json()).update.status).toBe("待审核");

    await login(request, "strategy");
    const approved = await request.post(`/api/progress/${draftBody.update.id}/review`, {
      data: { result: "已通过", comment: "e2e审核通过" }
    });
    expect(approved.ok()).toBeTruthy();
    expect((await approved.json()).update.status).toBe("已通过");

    await login(request, "dept_company");
    const toReturn = await request.post(`/api/tasks/${encodeURIComponent(task.code)}/progress`, {
      data: { action: "submit", progressPercent: basePercent + 3, content: "e2e退回测试", keyResults: "退回成果", nextPlan: "补正后重提", riskLevel: "低" }
    });
    const returnBody = await toReturn.json();
    await login(request, "strategy");
    const returned = await request.post(`/api/progress/${returnBody.update.id}/review`, {
      data: { result: "已退回", comment: "e2e退回修改" }
    });
    expect(returned.ok()).toBeTruthy();
    expect((await returned.json()).update.status).toBe("已退回");
  });

  test("collaboration, leader and admin accounts use distinct roles", async ({ request }) => {
    expect((await login(request, "dept_digital")).user.roleCode).toBe("COLLABORATING_DEPARTMENT");
    const collaboration = await request.get("/api/tasks?filter=collaboration&pageSize=5");
    expect((await collaboration.json()).items).toBeDefined();

    expect((await login(request, "leader")).user.roleCode).toBe("BANK_LEADER");
    const leaderDashboard = await request.get("/api/strategy/dashboard");
    expect(leaderDashboard.ok()).toBeTruthy();
    const review = await request.get("/api/strategy/progress-reviews");
    expect(review.status()).toBe(403);

    expect((await login(request, "admin")).user.roleCode).toBe("SYSTEM_ADMIN");
    const adminPage = await request.get("/admin");
    expect(adminPage.ok()).toBeTruthy();
  });
});
