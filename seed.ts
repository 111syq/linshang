import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { DEMO_PASSWORD } from "../src/lib/constants";

const prisma = new PrismaClient();

const rolePermissions: Record<string, string[]> = {
  SYSTEM_ADMIN: ["task:all", "user:manage", "data:import", "export:all", "review:all", "settings:manage"],
  STRATEGY_MANAGER: ["task:all", "review:all", "export:all", "kpi:manage", "report:manage", "risk:manage"],
  BANK_LEADER: ["task:read", "dashboard:read", "kpi:read", "risk:read", "export:read"],
  DEPARTMENT_MANAGER: ["task:department", "progress:write", "export:department"],
  COLLABORATING_DEPARTMENT: ["task:collaborate", "comment:write", "export:related"]
};

async function upsertRole(code: string, name: string) {
  const existing = await prisma.role.findFirst({ where: { OR: [{ code }, { name }] } });
  const role = existing
    ? await prisma.role.update({ where: { id: existing.id }, data: { code, name } })
    : await prisma.role.create({ data: { code, name } });
  await prisma.permission.deleteMany({ where: { roleId: role.id } });
  await prisma.permission.createMany({
    data: rolePermissions[code].map((permission) => ({
      roleId: role.id,
      code: permission,
      name: permission
    }))
  });
  return role;
}

async function department(name: string) {
  return prisma.department.upsert({ where: { name }, create: { name }, update: {} });
}

async function main() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const adminRole = await upsertRole("SYSTEM_ADMIN", "系统管理员");
  const strategyRole = await upsertRole("STRATEGY_MANAGER", "战略管理部门");
  const leaderRole = await upsertRole("BANK_LEADER", "行领导");
  const leadRole = await upsertRole("DEPARTMENT_MANAGER", "业务部门负责人");
  const collaboratorRole = await upsertRole("COLLABORATING_DEPARTMENT", "协同部门账号");

  const strategyDept = await department("战略管理办公室");
  const companyDept = await department("公司业务部");
  const retailDept = await department("个人业务部");
  const digitalDept = await department("数字金融部");
  await department("行领导");

  const users = [
    { username: "admin", displayName: "系统管理员", roleId: adminRole.id, departmentId: strategyDept.id },
    { username: "strategy", displayName: "战略管理办公室", roleId: strategyRole.id, departmentId: strategyDept.id },
    { username: "leader", displayName: "行领导", roleId: leaderRole.id, departmentId: null },
    { username: "dept_company", displayName: "公司业务部负责人", roleId: leadRole.id, departmentId: companyDept.id },
    { username: "dept_retail", displayName: "个人业务部负责人", roleId: leadRole.id, departmentId: retailDept.id },
    { username: "dept_digital", displayName: "数字金融部协同用户", roleId: collaboratorRole.id, departmentId: digitalDept.id }
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { username: user.username },
      create: { ...user, passwordHash },
      update: { ...user, passwordHash }
    });
  }

  const periodStart = new Date("2026-07-01T00:00:00+08:00");
  const periodEnd = new Date("2026-09-30T23:59:59+08:00");
  await prisma.reportingPeriod.upsert({
    where: { name: "2026年三季度" },
    create: { name: "2026年三季度", startDate: periodStart, endDate: periodEnd, status: "开放" },
    update: { startDate: periodStart, endDate: periodEnd, status: "开放" }
  });

  await prisma.notification.createMany({
    data: [
      { title: "2026年三季度填报已开放", content: "请各牵头部门在本周期内完成战略任务进度填报。", level: "info" },
      { title: "导入报告已生成", content: "可在任务中心数据来源抽屉查看导入报告。", level: "success" }
    ]
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
