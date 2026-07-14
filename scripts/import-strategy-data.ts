import fs from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import ExcelJS from "exceljs";
import mammoth from "mammoth";
import { parse } from "node-html-parser";
import {
  officialStatusFromSource,
  parseImplementationTime,
  parseYearMonth,
  plannedProgressPercent,
  warningForTask
} from "../src/lib/calculations";
import { SOURCE_DOCX, SOURCE_XLSX } from "../src/lib/constants";

const prisma = new PrismaClient();
const projectRoot = process.cwd();
const sourceDir = path.join(projectRoot, "data", "source");
const docxPath = path.join(sourceDir, SOURCE_DOCX);
const xlsxPath = path.join(sourceDir, SOURCE_XLSX);
const reportPath = path.join(projectRoot, "docs", "import-report.md");
const summaryPath = path.join(projectRoot, "data", "import-summary.json");

type Issue = {
  level: "info" | "warning" | "error";
  category: string;
  ref?: string;
  message: string;
};

type TaskSource = {
  code: string;
  businessLine: string;
  name: string;
  objective: string;
  leadDepartment: string;
  collaboratingDepartments: string[];
  priority: string;
  implementationTime: string;
  measures: string;
  completionCriteria: string;
  progressLabel: string;
  completion: string;
  sourceDocument: string;
};

type ExcelTaskSupplement = {
  code: string;
  name: string;
  objective?: string;
  leadDepartment?: string;
  collaboratingDepartments?: string[];
  priority?: string;
  implementationTime?: string;
  startDate?: Date | null;
  endDate?: Date | null;
  measures?: string;
  completionCriteria?: string;
  isDecisionRequired?: boolean;
  feedback?: string;
  adjustmentHistory?: string;
};

function cellText(value: unknown): string {
  return String(value ?? "").replace(/\u00a0/g, " ").replace(/\r/g, "").trim();
}

function splitDepartments(value: string): string[] {
  return value
    .split(/[、,，;；]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item) => !["无", "暂无", "-"].includes(item));
}

function normalizeDocxText(value: string): string {
  return value
    .replace(/\u00a0/g, " ")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractDocxTasks(issues: Issue[]): Promise<TaskSource[]> {
  const result = await mammoth.convertToHtml({ path: docxPath });
  for (const message of result.messages) {
    issues.push({ level: "info", category: "DOCX解析提示", message: message.message });
  }
  const root = parse(result.value);
  const tasks: TaskSource[] = [];
  for (const table of root.querySelectorAll("table")) {
    const values = new Map<string, string>();
    for (const row of table.querySelectorAll("tr")) {
      const cells = row.querySelectorAll("td,th").map((cell) => normalizeDocxText(cell.structuredText));
      if (cells.length < 2) continue;
      const key = cells[0].replace(/[:：]/g, "");
      const value = cells.slice(1).join("\n").trim();
      if (key) values.set(key, value);
    }
    const code = cellText(values.get("编号"));
    if (!code || !/^[A-Z]+-\d+/.test(code)) continue;
    const task: TaskSource = {
      code,
      businessLine: cellText(values.get("业务板块")),
      name: cellText(values.get("任务名称")),
      objective: cellText(values.get("任务目标")),
      leadDepartment: cellText(values.get("牵头部门")),
      collaboratingDepartments: splitDepartments(cellText(values.get("协同部门"))),
      priority: cellText(values.get("优先级")) || "中",
      implementationTime: cellText(values.get("实施时间")),
      measures: normalizeDocxText(values.get("关键实施举措") || ""),
      completionCriteria: normalizeDocxText(values.get("任务完成标准") || ""),
      progressLabel: cellText(values.get("当前进度")),
      completion: normalizeDocxText(values.get("任务完成情况") || ""),
      sourceDocument: SOURCE_DOCX
    };
    for (const [field, value] of Object.entries(task)) {
      if (field !== "collaboratingDepartments" && field !== "completion" && !value) {
        issues.push({ level: "warning", category: "DOCX缺失字段", ref: code, message: `${code} 缺少 ${field}` });
      }
    }
    tasks.push(task);
  }
  return tasks;
}

async function readWorkbook(): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(xlsxPath);
  return workbook;
}

function readExcelTaskSupplements(workbook: ExcelJS.Workbook, issues: Issue[]): Map<string, ExcelTaskSupplement> {
  const sheet = workbook.getWorksheet("任务卡片反馈版");
  const map = new Map<string, ExcelTaskSupplement>();
  if (!sheet) {
    issues.push({ level: "error", category: "Excel缺失工作表", message: "未找到任务卡片反馈版" });
    return map;
  }
  const seen = new Set<string>();
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber <= 2) return;
    const code = cellText(row.getCell(2).value);
    if (!code) return;
    if (seen.has(code)) {
      issues.push({ level: "warning", category: "重复任务编号", ref: code, message: `Excel任务卡片反馈版重复编号 ${code}` });
    }
    seen.add(code);
    const implementationTime = cellText(row.getCell(9).value);
    map.set(code, {
      code,
      name: cellText(row.getCell(4).value),
      objective: cellText(row.getCell(5).value),
      leadDepartment: cellText(row.getCell(6).value),
      collaboratingDepartments: splitDepartments(cellText(row.getCell(7).value)),
      priority: cellText(row.getCell(8).value),
      implementationTime,
      startDate: parseYearMonth(row.getCell(10).value, "start"),
      endDate: parseYearMonth(row.getCell(11).value, "end"),
      measures: normalizeDocxText(cellText(row.getCell(12).value)),
      completionCriteria: normalizeDocxText(cellText(row.getCell(13).value)),
      isDecisionRequired: /是|需|待/.test(cellText(row.getCell(14).value)),
      feedback: normalizeDocxText(cellText(row.getCell(16).value)),
      adjustmentHistory: normalizeDocxText(cellText(row.getCell(15).value))
    });
  });
  return map;
}

function parseNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const match = String(value ?? "").match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function inferUnit(name: string): string {
  const match = name.match(/[（(]([^）)]+)[）)]/);
  if (match) return match[1];
  if (/率|占比|达成/.test(name)) return "%";
  if (/收入|规模|余额|清收|贷款|存款|资产/.test(name)) return "亿元";
  if (/客户|企业|户/.test(name)) return "户";
  return "项";
}

async function importKpis(workbook: ExcelJS.Workbook, batchId: string, issues: Issue[]): Promise<number> {
  const sheet = workbook.getWorksheet("考核指标（业务反馈版）");
  if (!sheet) {
    issues.push({ level: "error", category: "Excel缺失工作表", message: "未找到考核指标（业务反馈版）" });
    return 0;
  }
  let line = "";
  let departmentName = "";
  let count = 0;
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const possibleLine = cellText(row.getCell(1).value);
    const name = cellText(row.getCell(2).value);
    const possibleDepartment = cellText(row.getCell(3).value);
    if (possibleLine) line = possibleLine;
    if (possibleDepartment) departmentName = possibleDepartment;
    if (!name || !line || !/[^\d.\s]/.test(name)) continue;
    const department = departmentName
      ? await prisma.department.upsert({
          where: { name: departmentName },
          create: { name: departmentName },
          update: {}
        })
      : null;
    const baseline2025 = parseNumber(row.getCell(4).value);
    const targets = [2026, 2027, 2028, 2029, 2030].map((year, offset) => ({
      year,
      targetValue: parseNumber(row.getCell(5 + offset).value)
    }));
    const kpi = await prisma.kPI.upsert({
      where: { line_name: { line, name } },
      create: {
        line,
        name,
        departmentId: department?.id,
        unit: inferUnit(name),
        baseline2025,
        target2026: targets[0].targetValue,
        target2027: targets[1].targetValue,
        target2028: targets[2].targetValue,
        target2029: targets[3].targetValue,
        target2030: targets[4].targetValue,
        dataNote: `来源：${SOURCE_XLSX} / 考核指标（业务反馈版） / 第${rowNumber}行`
      },
      update: {
        departmentId: department?.id,
        unit: inferUnit(name),
        baseline2025,
        target2026: targets[0].targetValue,
        target2027: targets[1].targetValue,
        target2028: targets[2].targetValue,
        target2029: targets[3].targetValue,
        target2030: targets[4].targetValue,
        dataNote: `来源：${SOURCE_XLSX} / 考核指标（业务反馈版） / 第${rowNumber}行`
      }
    });
    for (const target of targets) {
      await prisma.kPIAnnualValue.upsert({
        where: { kpiId_year: { kpiId: kpi.id, year: target.year } },
        create: { kpiId: kpi.id, year: target.year, targetValue: target.targetValue },
        update: { targetValue: target.targetValue }
      });
    }
    count += 1;
  }
  if (count !== 49) {
    issues.push({ level: "warning", category: "数量差异", message: `KPI预期约49项，实际导入${count}项。源表第50行为汇总数，未作为单项指标导入。` });
  }
  await prisma.importIssue.createMany({
    data: issues
      .filter((issue) => issue.category === "数量差异")
      .map((issue) => ({ batchId, level: issue.level, category: issue.category, ref: issue.ref, message: issue.message }))
  });
  return count;
}

async function importProjects(workbook: ExcelJS.Workbook, issues: Issue[]): Promise<number> {
  const sheet = workbook.getWorksheet("系统建设清单");
  if (!sheet) {
    issues.push({ level: "error", category: "Excel缺失工作表", message: "未找到系统建设清单" });
    return 0;
  }
  let count = 0;
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const serialNo = parseNumber(row.getCell(2).value);
    const name = cellText(row.getCell(3).value);
    if (!serialNo || !name) continue;
    const departmentName = cellText(row.getCell(4).value);
    const department = departmentName
      ? await prisma.department.upsert({ where: { name: departmentName }, create: { name: departmentName }, update: {} })
      : null;
    const plannedFinish = parseYearMonth(row.getCell(5).value, "end");
    await prisma.systemProject.upsert({
      where: { serialNo },
      create: {
        serialNo,
        name,
        departmentId: department?.id,
        plannedFinish,
        status: "待启动",
        progressPercent: 0,
        owner: departmentName ? `${departmentName}项目负责人` : null,
        dependencies: "待项目启动后补充依赖关系",
        risks: "未识别重大风险",
        latestProgress: "未填报"
      },
      update: {
        name,
        departmentId: department?.id,
        plannedFinish
      }
    });
    count += 1;
  }
  return count;
}

async function importTasks(tasks: TaskSource[], supplements: Map<string, ExcelTaskSupplement>, issues: Issue[]): Promise<number> {
  let count = 0;
  const seen = new Set<string>();
  const supplementByName = new Map<string, ExcelTaskSupplement>();
  for (const supplement of supplements.values()) {
    if (supplement.name) supplementByName.set(supplement.name, supplement);
  }
  for (const task of tasks) {
    const sourceCode = task.code;
    let code = sourceCode;
    if (seen.has(code)) {
      const nameMatched = supplementByName.get(task.name);
      if (nameMatched && !seen.has(nameMatched.code)) {
        code = nameMatched.code;
        issues.push({
          level: "warning",
          category: "重复任务编号",
          ref: sourceCode,
          message: `DOCX任务“${task.name}”重复使用编号 ${sourceCode}，根据Excel任务卡片反馈版同名记录校正为 ${code}。`
        });
      } else {
        issues.push({ level: "warning", category: "重复任务编号", ref: sourceCode, message: `DOCX重复任务编号 ${sourceCode}，未找到可校正编号，已跳过。` });
        continue;
      }
    }
    seen.add(code);
    const supplement = supplements.get(code);
    if (!supplement) {
      issues.push({ level: "warning", category: "DOCX与Excel差异", ref: code, message: "Excel任务卡片反馈版未找到对应编号" });
    } else {
      const diffFields: string[] = [];
      if (supplement.objective && supplement.objective !== task.objective) diffFields.push("任务目标");
      if (supplement.leadDepartment && supplement.leadDepartment !== task.leadDepartment) diffFields.push("牵头部门");
      if (supplement.priority && supplement.priority !== task.priority) diffFields.push("优先级");
      if (supplement.measures && supplement.measures !== task.measures) diffFields.push("关键实施举措");
      if (diffFields.length) {
        issues.push({
          level: "info",
          category: "DOCX与Excel字段差异",
          ref: code,
          message: `${code} 存在字段差异：${diffFields.join("、")}。按DOCX正式任务卡为准。`
        });
      }
    }
    const businessLine = await prisma.businessLine.upsert({
      where: { name: task.businessLine },
      create: { name: task.businessLine, code: code.split("-")[0] },
      update: { code: code.split("-")[0] }
    });
    const leadDepartment = await prisma.department.upsert({
      where: { name: task.leadDepartment },
      create: { name: task.leadDepartment },
      update: {}
    });
    const parsed = parseImplementationTime(task.implementationTime);
    const startDate = supplement?.startDate || parsed.startDate;
    const endDate = supplement?.endDate || parsed.endDate;
    if (!startDate || !endDate) {
      issues.push({ level: "warning", category: "日期异常", ref: code, message: `${code} 实施时间无法完整解析：${task.implementationTime}` });
    }
    const progressPercent = 0;
    const planned = plannedProgressPercent(startDate, endDate, new Date("2026-07-13T12:00:00+08:00"));
    const status = officialStatusFromSource(task.progressLabel, progressPercent);
    const warning = warningForTask({
      status,
      progressPercent,
      plannedProgressPercent: planned,
      priority: task.priority,
      endDate,
      today: new Date("2026-07-13T12:00:00+08:00")
    });
    const saved = await prisma.task.upsert({
      where: { code },
      create: {
        code,
        businessLineId: businessLine.id,
        name: task.name,
        objective: task.objective,
        leadDepartmentId: leadDepartment.id,
        priority: task.priority || "中",
        implementationTime: task.implementationTime,
        startDate,
        endDate,
        measures: task.measures,
        completionCriteria: task.completionCriteria,
        status,
        progressPercent,
        plannedProgressPercent: planned,
        riskLevel: warning.riskLevel,
        healthStatus: warning.healthStatus,
        isDecisionRequired: supplement?.isDecisionRequired || false,
        currentCompletion: task.completion || "未填报",
        nextPlan: "等待牵头部门首次填报",
        sourceDocument: task.sourceDocument,
        sourceExcel: SOURCE_XLSX,
        feedback: supplement?.feedback || null,
        adjustmentHistory: supplement?.adjustmentHistory || null,
        importedAt: new Date()
      },
      update: {
        businessLineId: businessLine.id,
        name: task.name,
        objective: task.objective,
        leadDepartmentId: leadDepartment.id,
        priority: task.priority || "中",
        implementationTime: task.implementationTime,
        startDate,
        endDate,
        measures: task.measures,
        completionCriteria: task.completionCriteria,
        status,
        progressPercent,
        plannedProgressPercent: planned,
        riskLevel: warning.riskLevel,
        healthStatus: warning.healthStatus,
        isDecisionRequired: supplement?.isDecisionRequired || false,
        currentCompletion: task.completion || "未填报",
        sourceDocument: task.sourceDocument,
        sourceExcel: SOURCE_XLSX,
        feedback: supplement?.feedback || null,
        adjustmentHistory: supplement?.adjustmentHistory || null,
        importedAt: new Date(),
        deletedAt: null
      }
    });
    await prisma.taskCollaboratingDepartment.deleteMany({ where: { taskId: saved.id } });
    for (const departmentName of task.collaboratingDepartments) {
      const department = await prisma.department.upsert({ where: { name: departmentName }, create: { name: departmentName }, update: {} });
      await prisma.taskCollaboratingDepartment.upsert({
        where: { taskId_departmentId: { taskId: saved.id, departmentId: department.id } },
        create: { taskId: saved.id, departmentId: department.id },
        update: {}
      });
    }
    await prisma.taskMilestone.deleteMany({ where: { taskId: saved.id } });
    const milestoneDates = [startDate, endDate].filter(Boolean) as Date[];
    await prisma.taskMilestone.createMany({
      data: [
        {
          taskId: saved.id,
          title: "启动建档",
          dueDate: milestoneDates[0] || null,
          weight: 20,
          status: status === "待启动" ? "待启动" : "已完成",
          description: "完成任务责任、协同部门和实施路径确认"
        },
        {
          taskId: saved.id,
          title: "阶段推进",
          dueDate: milestoneDates[1] || null,
          weight: 50,
          status: "待启动",
          description: "按年度目标推进关键实施举措"
        },
        {
          taskId: saved.id,
          title: "验收评估",
          dueDate: milestoneDates[1] || null,
          weight: 30,
          status: "待启动",
          description: "完成任务标准验证、绩效复盘和资料归档"
        }
      ]
    });
    await prisma.riskItem.deleteMany({ where: { taskId: saved.id } });
    for (const warningType of warning.warningTypes) {
      await prisma.riskItem.create({
        data: {
          taskId: saved.id,
          type: warningType,
          level: warning.riskLevel,
          title: `${code} ${warningType}`,
          dueDate: endDate,
          status: "未处理"
        }
      });
    }
    count += 1;
  }
  for (const code of supplements.keys()) {
    if (!seen.has(code)) {
      issues.push({ level: "warning", category: "DOCX与Excel差异", ref: code, message: `Excel存在任务 ${code}，DOCX未找到，未作为正式任务导入。` });
    }
  }
  return count;
}

async function writeReport(params: {
  batchNo: string;
  taskCount: number;
  kpiCount: number;
  projectCount: number;
  issues: Issue[];
  ignoredSheets: string[];
}) {
  const issueRows = params.issues.length
    ? params.issues
        .map((issue) => `| ${issue.level} | ${issue.category} | ${issue.ref || "-"} | ${issue.message.replace(/\|/g, "/")} |`)
        .join("\n")
    : "| info | 无 | - | 未发现异常 |";
  const content = `# 临商银行“十五五”战略规划任务管理平台导入报告

- 导入批次：${params.batchNo}
- DOCX来源：${SOURCE_DOCX}
- Excel来源：${SOURCE_XLSX}
- 导入时间：${new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}

## 导入结果

| 类型 | 预期规模 | 实际导入 | 说明 |
|---|---:|---:|---|
| 战略任务 | 约95项 | ${params.taskCount} | DOCX正式任务卡为主来源 |
| 考核指标 | 约49项 | ${params.kpiCount} | 采用“考核指标（业务反馈版）”，源表第50行为汇总行未作为单项导入 |
| 系统建设项目 | 约31项 | ${params.projectCount} | 采用“系统建设清单” |

## 异常与差异

| 级别 | 类别 | 引用 | 说明 |
|---|---|---|---|
${issueRows}

## 被忽略的历史/统计工作表

${params.ignoredSheets.map((sheet) => `- ${sheet}`).join("\n")}

## 状态初始化说明

- 未明确勾选且无审核通过进度的任务初始化为“待启动”，完成比例为0%。
- “草稿、待审核、已通过、已退回”仅作为进度填报审核状态，不作为正式任务状态。
- 没有提交填报的任务显示“未填报”。
- 计划进度按起止日期线性计算，仅用于预警和对比，不改变正式任务状态。
`;
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, content, "utf8");
  await fs.mkdir(path.dirname(summaryPath), { recursive: true });
  await fs.writeFile(
    summaryPath,
    JSON.stringify(
      {
        batchNo: params.batchNo,
        docxFile: SOURCE_DOCX,
        excelFile: SOURCE_XLSX,
        taskCount: params.taskCount,
        kpiCount: params.kpiCount,
        projectCount: params.projectCount,
        issueCount: params.issues.length,
        reportPath: "docs/import-report.md",
        importedAt: new Date().toISOString()
      },
      null,
      2
    ),
    "utf8"
  );
}

async function main() {
  const issues: Issue[] = [];
  const workbook = await readWorkbook();
  const ignoredSheets = workbook.worksheets
    .map((sheet) => sheet.name)
    .filter((name) => !["任务卡片反馈版", "考核指标（业务反馈版）", "系统建设清单"].includes(name));
  for (const sheet of ignoredSheets) {
    if (/历史|统计|042|041|董事长|差异|发送|沟通|考核指标$/.test(sheet)) {
      issues.push({ level: "info", category: "被忽略工作表", ref: sheet, message: "该工作表仅作为历史、沟通或统计校验来源，未覆盖正式数据。" });
    }
  }
  const tasks = await extractDocxTasks(issues);
  if (tasks.length !== 95) {
    issues.push({ level: "warning", category: "数量差异", message: `战略任务预期约95项，DOCX实际识别${tasks.length}项。` });
  }
  const supplements = readExcelTaskSupplements(workbook, issues);
  const batchNo = `IMPORT-${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14)}`;
  const batch = await prisma.importBatch.create({
    data: {
      batchNo,
      docxFile: SOURCE_DOCX,
      excelFile: SOURCE_XLSX,
      taskCount: 0,
      kpiCount: 0,
      projectCount: 0,
      issueCount: 0
    }
  });
  const taskCount = await importTasks(tasks, supplements, issues);
  const kpiCount = await importKpis(workbook, batch.id, issues);
  const projectCount = await importProjects(workbook, issues);
  await prisma.importIssue.createMany({
    data: issues.map((issue) => ({
      batchId: batch.id,
      level: issue.level,
      category: issue.category,
      ref: issue.ref,
      message: issue.message
    }))
  });
  await prisma.importBatch.update({
    where: { id: batch.id },
    data: {
      taskCount,
      kpiCount,
      projectCount,
      issueCount: issues.length,
      finishedAt: new Date()
    }
  });
  await writeReport({ batchNo, taskCount, kpiCount, projectCount, issues, ignoredSheets });
  console.log(`Imported ${taskCount} tasks, ${kpiCount} KPIs, ${projectCount} projects. Issues: ${issues.length}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
