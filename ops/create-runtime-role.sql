-- Run once as the database administrator after migrations. Set a unique password
-- separately with psql's \password peopleos_runtime, or via your secret manager.
CREATE ROLE peopleos_runtime LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;
GRANT USAGE ON SCHEMA public TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  "Tenant", "User", "Department", "Employee", "Invitation", "LeaveRequest", "AuthSession"
  TO peopleos_runtime;
GRANT SELECT, INSERT ON "AuditEvent" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE ON "PolicyDocument", "AssistantDraft" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE ON "LeavePolicy", "LeaveNotification" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE ON "SalaryStructure", "PayrollRun" TO peopleos_runtime;
GRANT SELECT, INSERT, DELETE ON "PayrollItem" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE ON "Subscription" TO peopleos_runtime;
GRANT SELECT, INSERT ON "BillingEvent" TO peopleos_runtime;

GRANT SELECT, INSERT, UPDATE ON "Correction" TO peopleos_runtime;
GRANT SELECT, INSERT, DELETE ON "Holiday" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE ("startedAt", "endedAt") ON "AttendanceShift" TO peopleos_runtime;

GRANT SELECT, INSERT, UPDATE ON "PersonnelDate","Equipment","Departure" TO peopleos_runtime;
GRANT SELECT, INSERT, DELETE ON "StaffFile" TO peopleos_runtime;

GRANT SELECT, INSERT, UPDATE ON "Expense" TO peopleos_runtime;

GRANT SELECT, INSERT, UPDATE ON "WorkspaceOption" TO peopleos_runtime;
GRANT SELECT, INSERT ON "Feedback" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Recovery" TO peopleos_runtime;
