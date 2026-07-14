import fs from "node:fs/promises";
import path from "node:path";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { chromium } from "@playwright/test";
import { APP_NAME, FORBIDDEN_PROJECT_TEXT, PROJECT_ID } from "../src/lib/constants";

const root = process.cwd();
const baseURL = "http://127.0.0.1:3100";

async function fetchOk(url: string) {
  try {
    const response = await fetch(url);
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForHealth(timeoutMs = 90_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await fetchOk(`${baseURL}/api/health`)) return;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error("3100端口未启动或/api/health不可访问");
}

function run(command: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} failed with ${code}`));
    });
  });
}

async function maybeStartServer() {
  if (await fetchOk(`${baseURL}/api/health`)) return null;
  await run("npm", ["run", "db:prepare"]);
  try {
    await fs.access(path.join(root, ".next", "BUILD_ID"));
  } catch {
    await run("npm", ["run", "build"]);
  }
  const child = spawn("npm", ["run", "start"], { cwd: root, stdio: "pipe", shell: process.platform === "win32" });
  child.stdout.on("data", (chunk) => process.stdout.write(chunk));
  child.stderr.on("data", (chunk) => process.stderr.write(chunk));
  await waitForHealth();
  return child;
}

async function scanForbiddenText() {
  const files: string[] = [];
  async function walk(dir: string) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (["node_modules", ".next", ".git", ".cache", ".npm-cache", "docs/review", "data/source", "public/uploads"].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (/\.(ts|tsx|json|md|css|mjs|js|html|yml|yaml)$/.test(entry.name)) files.push(full);
    }
  }
  await walk(root);
  const hits: string[] = [];
  for (const file of files) {
    const text = await fs.readFile(file, "utf8");
    for (const forbidden of FORBIDDEN_PROJECT_TEXT) {
      if (text.includes(forbidden)) hits.push(`${path.relative(root, file)}: ${forbidden}`);
    }
  }
  if (hits.length) throw new Error(`发现错误项目内容：\n${hits.join("\n")}`);
}

async function verifyBrowser() {
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  try {
    browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  } catch (error) {
    console.warn(`Playwright浏览器启动受限，改用HTTP验收：${error instanceof Error ? error.message : String(error)}`);
    await verifyHttpFallback();
    return;
  }
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consoleErrors: string[] = [];
  const failedResources: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("response", (response) => {
    const url = response.url();
    if ((url.includes("/_next/static") || url.endsWith(".css") || url.endsWith(".js")) && response.status() >= 400) {
      failedResources.push(`${response.status()} ${url}`);
    }
  });
  const health = await (await page.goto(`${baseURL}/api/health`))?.json();
  if (health.project !== PROJECT_ID || health.appName !== APP_NAME || health.database !== "connected") {
    throw new Error(`健康检查返回异常：${JSON.stringify(health)}`);
  }
  const login = await page.goto(`${baseURL}/login`);
  if (!login?.ok()) throw new Error("/login未返回200");
  await page.getByLabel("用户名").fill("strategy");
  await page.getByLabel("密码").fill("Linshang@2026");
  await page.getByRole("button", { name: "登录" }).click();
  await page.waitForURL("**/strategy/dashboard");
  await page.waitForSelector("text=战略管理部门驾驶舱");
  if (!(await page.title()).includes("临商银行")) throw new Error("页面标题不包含临商银行");
  const bodyText = await page.locator("body").innerText();
  if (!bodyText.includes("战略管理部门驾驶舱")) throw new Error("登录后未进入战略管理部门驾驶舱");
  if (bodyText.includes("STATIC PREVIEW")) throw new Error("页面仍显示STATIC PREVIEW");
  if (bodyText.includes("待我填报")) throw new Error("页面仍显示待我填报通用入口");
  if (FORBIDDEN_PROJECT_TEXT.some((forbidden) => bodyText.includes(forbidden))) throw new Error("页面包含错误项目文案");
  await page.getByRole("button", { name: "退出登录" }).click();
  await page.waitForURL("**/login");
  await page.getByLabel("用户名").fill("dept_company");
  await page.getByLabel("密码").fill("Linshang@2026");
  await page.getByRole("button", { name: "登录" }).click();
  await page.waitForURL("**/department/lead-tasks");
  await page.waitForSelector("text=由我牵头");
  const taskCards = await page.locator(".bank-card").count();
  if (taskCards < 1) throw new Error("业务部门工作台未显示真实任务数据");
  const bullets = await page.locator("body > ul, body > ol").count();
  if (bullets > 0) throw new Error("页面出现默认项目符号业务菜单");
  if (failedResources.length) throw new Error(`CSS/JS资源失败：${failedResources.join("\n")}`);
  if (consoleErrors.some((item) => !/favicon|ResizeObserver/.test(item))) {
    throw new Error(`浏览器控制台错误：${consoleErrors.join("\n")}`);
  }
  await browser.close();
}

async function verifyHttpFallback() {
  const healthResponse = await fetch(`${baseURL}/api/health`);
  if (!healthResponse.ok) throw new Error("/api/health不可访问");
  const health = await healthResponse.json();
  if (health.project !== PROJECT_ID || health.appName !== APP_NAME || health.database !== "connected") {
    throw new Error(`健康检查返回异常：${JSON.stringify(health)}`);
  }
  const loginResponse = await fetch(`${baseURL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "strategy", password: "Linshang@2026" })
  });
  if (!loginResponse.ok) throw new Error("strategy账号登录失败");
  const strategyCookie = loginResponse.headers.get("set-cookie")?.split(";")[0] || "";
  const dashboard = await fetch(`${baseURL}/strategy/dashboard`, { headers: { cookie: strategyCookie } });
  if (!dashboard.ok) throw new Error("战略管理部门驾驶舱页面不可访问");
  const dashboardData = await (await fetch(`${baseURL}/api/strategy/dashboard`, { headers: { cookie: strategyCookie } })).json();
  if (!dashboardData.summary?.totalTasks || !dashboardData.incompleteKpis) throw new Error("战略驾驶舱接口数据异常");
  const taskData = await (await fetch(`${baseURL}/api/tasks?pageSize=1`, { headers: { cookie: strategyCookie } })).json();
  if ("needReport" in taskData.stats) throw new Error("任务统计仍包含needReport");
  const deptLogin = await fetch(`${baseURL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "dept_company", password: "Linshang@2026" })
  });
  const deptCookie = deptLogin.headers.get("set-cookie")?.split(";")[0] || "";
  const forbidden = await fetch(`${baseURL}/strategy/dashboard`, { headers: { cookie: deptCookie } });
  if (!(await forbidden.text()).includes("暂无访问权限")) throw new Error("部门账号访问战略驾驶舱未返回403页面");
  const tasks = await (await fetch(`${baseURL}/api/tasks?filter=lead&pageSize=5`, { headers: { cookie: deptCookie } })).json();
  if (!tasks.items?.length || tasks.items.some((item: { leadDepartment: { name: string } }) => item.leadDepartment.name !== "公司业务部")) {
    throw new Error("业务部门牵头任务数据范围异常");
  }
}

async function main() {
  const packageJson = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8")) as { name?: string };
  if (packageJson.name !== PROJECT_ID) throw new Error("package.json名称不是linshang-strategy-platform");
  await scanForbiddenText();
  let server: ChildProcessWithoutNullStreams | null = null;
  try {
    server = await maybeStartServer();
    await verifyBrowser();
  } finally {
    if (server) server.kill("SIGTERM");
  }
  console.log("verify:project passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
