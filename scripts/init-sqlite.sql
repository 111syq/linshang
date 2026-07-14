PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS "Role" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "Role_name_key" ON "Role"("name");
CREATE UNIQUE INDEX IF NOT EXISTS "Role_code_key" ON "Role"("code");

CREATE TABLE IF NOT EXISTS "Department" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "Department_name_key" ON "Department"("name");

CREATE TABLE IF NOT EXISTS "User" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "username" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "roleId" TEXT NOT NULL,
  "departmentId" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "User_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "User_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");

CREATE TABLE IF NOT EXISTS "Permission" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "roleId" TEXT NOT NULL,
  CONSTRAINT "Permission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Permission_roleId_code_key" ON "Permission"("roleId", "code");

CREATE TABLE IF NOT EXISTS "BusinessLine" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "BusinessLine_name_key" ON "BusinessLine"("name");

CREATE TABLE IF NOT EXISTS "Task" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL,
  "businessLineId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "objective" TEXT NOT NULL,
  "leadDepartmentId" TEXT NOT NULL,
  "priority" TEXT NOT NULL,
  "implementationTime" TEXT NOT NULL,
  "startDate" DATETIME,
  "endDate" DATETIME,
  "measures" TEXT NOT NULL,
  "completionCriteria" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT '待启动',
  "progressPercent" INTEGER NOT NULL DEFAULT 0,
  "plannedProgressPercent" INTEGER NOT NULL DEFAULT 0,
  "riskLevel" TEXT NOT NULL DEFAULT '低',
  "healthStatus" TEXT NOT NULL DEFAULT '正常',
  "isDecisionRequired" BOOLEAN NOT NULL DEFAULT 0,
  "currentCompletion" TEXT NOT NULL DEFAULT '未填报',
  "nextPlan" TEXT NOT NULL DEFAULT '待填报后生成下一步计划',
  "sourceDocument" TEXT NOT NULL,
  "sourceExcel" TEXT,
  "feedback" TEXT,
  "adjustmentHistory" TEXT,
  "deletedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  "importedAt" DATETIME,
  CONSTRAINT "Task_businessLineId_fkey" FOREIGN KEY ("businessLineId") REFERENCES "BusinessLine" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Task_leadDepartmentId_fkey" FOREIGN KEY ("leadDepartmentId") REFERENCES "Department" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Task_code_key" ON "Task"("code");
CREATE INDEX IF NOT EXISTS "Task_status_idx" ON "Task"("status");
CREATE INDEX IF NOT EXISTS "Task_priority_idx" ON "Task"("priority");

CREATE TABLE IF NOT EXISTS "TaskCollaboratingDepartment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "taskId" TEXT NOT NULL,
  "departmentId" TEXT NOT NULL,
  CONSTRAINT "TaskCollaboratingDepartment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TaskCollaboratingDepartment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "TaskCollaboratingDepartment_taskId_departmentId_key" ON "TaskCollaboratingDepartment"("taskId", "departmentId");

CREATE TABLE IF NOT EXISTS "TaskMilestone" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "taskId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "dueDate" DATETIME,
  "weight" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT '待启动',
  "description" TEXT,
  CONSTRAINT "TaskMilestone_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ReportingPeriod" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "startDate" DATETIME NOT NULL,
  "endDate" DATETIME NOT NULL,
  "status" TEXT NOT NULL DEFAULT '开放'
);
CREATE UNIQUE INDEX IF NOT EXISTS "ReportingPeriod_name_key" ON "ReportingPeriod"("name");

CREATE TABLE IF NOT EXISTS "ProgressUpdate" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "taskId" TEXT NOT NULL,
  "periodId" TEXT,
  "progressPercent" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "keyResults" TEXT NOT NULL,
  "nextPlan" TEXT NOT NULL,
  "issues" TEXT NOT NULL,
  "riskLevel" TEXT NOT NULL,
  "coordinationNeeded" TEXT NOT NULL,
  "decisionNeeded" TEXT NOT NULL,
  "expectedFinishDate" DATETIME,
  "status" TEXT NOT NULL DEFAULT '草稿',
  "reporterId" TEXT NOT NULL,
  "submittedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "ProgressUpdate_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ProgressUpdate_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "ReportingPeriod" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ProgressUpdate_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ProgressReview" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "updateId" TEXT NOT NULL,
  "reviewerId" TEXT NOT NULL,
  "result" TEXT NOT NULL,
  "comment" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProgressReview_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "ProgressUpdate" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ProgressReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "DecisionItem" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "taskId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT '待决策',
  "owner" TEXT,
  "dueDate" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DecisionItem_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "CoordinationItem" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "taskId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT '待协调',
  "owner" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CoordinationItem_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "SystemProject" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "serialNo" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "departmentId" TEXT,
  "plannedFinish" DATETIME,
  "actualFinish" DATETIME,
  "status" TEXT NOT NULL DEFAULT '待启动',
  "progressPercent" INTEGER NOT NULL DEFAULT 0,
  "owner" TEXT,
  "dependencies" TEXT,
  "risks" TEXT,
  "latestProgress" TEXT,
  "relatedTaskId" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SystemProject_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "SystemProject_relatedTaskId_fkey" FOREIGN KEY ("relatedTaskId") REFERENCES "Task" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "SystemProject_serialNo_key" ON "SystemProject"("serialNo");

CREATE TABLE IF NOT EXISTS "RiskItem" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "taskId" TEXT,
  "projectId" TEXT,
  "type" TEXT NOT NULL,
  "level" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT '未处理',
  "dueDate" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RiskItem_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RiskItem_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "SystemProject" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Attachment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "taskId" TEXT,
  "name" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Attachment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Comment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "taskId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Comment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Comment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "KPI" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "line" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "departmentId" TEXT,
  "unit" TEXT NOT NULL,
  "baseline2025" REAL,
  "target2026" REAL,
  "target2027" REAL,
  "target2028" REAL,
  "target2029" REAL,
  "target2030" REAL,
  "actualYear" INTEGER,
  "actualValue" REAL,
  "achievementRate" REAL,
  "status" TEXT NOT NULL DEFAULT '待填报',
  "dataNote" TEXT,
  "relatedTaskId" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "KPI_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "KPI_relatedTaskId_fkey" FOREIGN KEY ("relatedTaskId") REFERENCES "Task" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "KPI_line_name_key" ON "KPI"("line", "name");

CREATE TABLE IF NOT EXISTS "KPIAnnualValue" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "kpiId" TEXT NOT NULL,
  "year" INTEGER NOT NULL,
  "targetValue" REAL,
  "actualValue" REAL,
  "status" TEXT NOT NULL DEFAULT '待填报',
  CONSTRAINT "KPIAnnualValue_kpiId_fkey" FOREIGN KEY ("kpiId") REFERENCES "KPI" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "KPIAnnualValue_kpiId_year_key" ON "KPIAnnualValue"("kpiId", "year");

CREATE TABLE IF NOT EXISTS "Notification" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "level" TEXT NOT NULL DEFAULT 'info',
  "readAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "AuditLog" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT,
  "taskId" TEXT,
  "action" TEXT NOT NULL,
  "detail" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "AuditLog_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ImportBatch" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "batchNo" TEXT NOT NULL,
  "docxFile" TEXT NOT NULL,
  "excelFile" TEXT NOT NULL,
  "taskCount" INTEGER NOT NULL,
  "kpiCount" INTEGER NOT NULL,
  "projectCount" INTEGER NOT NULL,
  "issueCount" INTEGER NOT NULL,
  "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" DATETIME
);
CREATE UNIQUE INDEX IF NOT EXISTS "ImportBatch_batchNo_key" ON "ImportBatch"("batchNo");

CREATE TABLE IF NOT EXISTS "ImportIssue" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "batchId" TEXT NOT NULL,
  "level" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "ref" TEXT,
  "message" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ImportIssue_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ImportBatch" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
