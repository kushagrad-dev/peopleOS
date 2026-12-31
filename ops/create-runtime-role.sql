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

GRANT SELECT, INSERT ON "WorkCalendar" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE ON "Attendance" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE ON "EmployeeAllowance" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE ON "EmployeeRecord" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE ON "TimePlan" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE ON "PayrollAdjustment" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON "RequestWindow" TO peopleos_runtime;
