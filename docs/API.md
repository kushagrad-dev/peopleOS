# PeopleOS API reference

All routes use the /api prefix. The local release is served by [the HTTPS proxy](https://localhost:8443). Use JSON unless a handler accepts multipart data or returns a download. The login response contains a short-lived access token. Authenticated calls use a Bearer token. Refresh and logout require the HttpOnly session cookie and an allowed Origin. Keep tokens out of logs and query strings.

Role annotations are additional checks. Handlers also enforce ownership, tenant scope, session state and workflow rules. The source links show request fields and response shapes. See the integration test for synthetic examples.

## Assistant

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| GET | `/api/assistant/policies` | Session · OWNER, ADMIN, HR_MANAGER | [list](../src/modules/assistant/assistant.controller.ts#L17) |
| POST | `/api/assistant/policies` | Session · OWNER, ADMIN, HR_MANAGER | [create](../src/modules/assistant/assistant.controller.ts#L20) |
| PATCH | `/api/assistant/policies/:id` | Session · OWNER, ADMIN, HR_MANAGER | [edit](../src/modules/assistant/assistant.controller.ts#L23) |
| PATCH | `/api/assistant/policies/:id/archive` | Session · OWNER, ADMIN, HR_MANAGER | [archive](../src/modules/assistant/assistant.controller.ts#L28) |
| GET | `/api/assistant/settings` | Session | [settings](../src/modules/assistant/assistant.controller.ts#L31) |
| PATCH | `/api/assistant/settings` | Session · OWNER | [setSettings](../src/modules/assistant/assistant.controller.ts#L34) |
| POST | `/api/assistant/ask` | Session · Throttled | [ask](../src/modules/assistant/assistant.controller.ts#L39) |
| GET | `/api/assistant/my-leave` | Session | [myLeave](../src/modules/assistant/assistant.controller.ts#L42) |
| GET | `/api/assistant/team-summary` | Session · OWNER, ADMIN, HR_MANAGER | [team](../src/modules/assistant/assistant.controller.ts#L45) |
| POST | `/api/assistant/drafts` | Session · Throttled | [draft](../src/modules/assistant/assistant.controller.ts#L48) |
| PATCH | `/api/assistant/drafts/:id/confirm` | Session | [confirm](../src/modules/assistant/assistant.controller.ts#L51) |
| PATCH | `/api/assistant/drafts/:id/discard` | Session | [discard](../src/modules/assistant/assistant.controller.ts#L54) |

## Audit

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| GET | `/api/audit` | Session · OWNER, ADMIN | [list](../src/modules/audit/audit.controller.ts#L15) |

## Account Security

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| GET | `/api/auth/security` | Session | [status](../src/modules/auth/account-security.ts#L167) |
| POST | `/api/auth/security/setup` | Session · Throttled | [setup](../src/modules/auth/account-security.ts#L200) |
| POST | `/api/auth/security/confirm` | Session · Throttled | [confirm](../src/modules/auth/account-security.ts#L217) |
| POST | `/api/auth/security/require-mfa` | Session · OWNER · Throttled | [requireMfa](../src/modules/auth/account-security.ts#L255) |
| POST | `/api/auth/security/sign-out-others` | Session | [revokeOthers](../src/modules/auth/account-security.ts#L266) |
| POST | `/api/auth/security/codes` | Session · Throttled | [replaceCodes](../src/modules/auth/account-security.ts#L285) |
| POST | `/api/auth/security/password` | Session · Throttled | [change](../src/modules/auth/account-security.ts#L314) |
| POST | `/api/auth/request-reset` | Handler checks · Throttled | [requestReset](../src/modules/auth/account-security.ts#L328) |
| POST | `/api/auth/security/notices` | Session | [preferences](../src/modules/auth/account-security.ts#L345) |
| POST | `/api/auth/recover` | Handler checks · Throttled | [recover](../src/modules/auth/account-security.ts#L351) |
| GET | `/api/auth/invitations` | Session · OWNER, ADMIN, HR_MANAGER | [invitations](../src/modules/auth/account-security.ts#L382) |
| POST | `/api/auth/invitations/:id/revoke` | Session · OWNER, ADMIN, HR_MANAGER | [revoke](../src/modules/auth/account-security.ts#L393) |

## Auth

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Handler checks · Throttled | [register](../src/modules/auth/auth.controller.ts#L37) |
| POST | `/api/auth/login` | Handler checks · Throttled | [login](../src/modules/auth/auth.controller.ts#L44) |
| POST | `/api/auth/refresh` | Handler checks · Throttled | [refresh](../src/modules/auth/auth.controller.ts#L51) |
| POST | `/api/auth/logout` | Handler checks | [logout](../src/modules/auth/auth.controller.ts#L59) |
| POST | `/api/auth/invitations` | Session · OWNER, ADMIN, HR_MANAGER | [createInvitation](../src/modules/auth/auth.controller.ts#L91) |
| GET | `/api/auth/profile` | Session | [getProfile](../src/modules/auth/auth.controller.ts#L109) |

## Billing

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| GET | `/api/billing` | Session · OWNER, ADMIN | [summary](../src/modules/billing/billing.controller.ts#L15) |
| PATCH | `/api/billing/sandbox/plan` | Session · OWNER | [change](../src/modules/billing/billing.controller.ts#L23) |
| POST | `/api/billing/sandbox/events` | Handler checks | [receive](../src/modules/billing/billing.controller.ts#L30) |

## Provider

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| POST | `/api/billing/provider/checkout` | Session · OWNER | [checkout](../src/modules/billing/provider.ts#L50) |
| POST | `/api/billing/provider/portal` | Session · OWNER | [portal](../src/modules/billing/provider.ts#L109) |
| POST | `/api/billing/provider/events` | Handler checks | [event](../src/modules/billing/provider.ts#L125) |

## Departments

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| POST | `/api/departments` | Session · OWNER, ADMIN, HR_MANAGER | [createDepartment](../src/modules/departments/departments.controller.ts#L37) |
| GET | `/api/departments` | Session · OWNER, ADMIN, HR_MANAGER | [getDepartments](../src/modules/departments/departments.controller.ts#L72) |
| PATCH | `/api/departments/:id` | Session · OWNER, ADMIN, HR_MANAGER | [updateDepartment](../src/modules/departments/departments.controller.ts#L95) |
| GET | `/api/departments/:id/employees` | Session · OWNER, ADMIN, HR_MANAGER | [getDepartmentEmployees](../src/modules/departments/departments.controller.ts#L145) |

## Employees

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| PATCH | `/api/employees/:id` | Session · OWNER, ADMIN, HR_MANAGER | [updateEmployee](../src/modules/employees/employees.controller.ts#L41) |
| PATCH | `/api/employees/:id/status` | Session · OWNER, ADMIN, HR_MANAGER | [updateEmployeeStatus](../src/modules/employees/employees.controller.ts#L137) |
| POST | `/api/employees` | Session · OWNER, ADMIN, HR_MANAGER | [createEmployee](../src/modules/employees/employees.controller.ts#L208) |
| PATCH | `/api/employees/:id/archive` | Session · OWNER, ADMIN, HR_MANAGER | [archiveEmployee](../src/modules/employees/employees.controller.ts#L276) |
| PATCH | `/api/employees/:id/restore` | Session · OWNER, ADMIN, HR_MANAGER | [restoreEmployee](../src/modules/employees/employees.controller.ts#L282) |
| GET | `/api/employees/archived` | Session · OWNER, ADMIN, HR_MANAGER | [getArchivedEmployees](../src/modules/employees/employees.controller.ts#L309) |
| GET | `/api/employees` | Session · OWNER, ADMIN, HR_MANAGER | [getEmployees](../src/modules/employees/employees.controller.ts#L322) |

## Records

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| GET | `/api/employees/:employeeId/records` | Session · OWNER, ADMIN, HR_MANAGER | [list](../src/modules/employees/records.controller.ts#L92) |
| POST | `/api/employees/:employeeId/records/:id/redact` | Session · OWNER | [redact](../src/modules/employees/records.controller.ts#L108) |
| POST | `/api/employees/:employeeId/records` | Session · OWNER, ADMIN, HR_MANAGER | [create](../src/modules/employees/records.controller.ts#L123) |
| POST | `/api/employees/:employeeId/records/:id/complete` | Session · OWNER, ADMIN, HR_MANAGER | [complete](../src/modules/employees/records.controller.ts#L178) |
| GET | `/api/employees/:employeeId/records/:id/file` | Session · OWNER, ADMIN, HR_MANAGER | [download](../src/modules/employees/records.controller.ts#L192) |

## Transfer

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| POST | `/api/employees/data/import` | Session · OWNER, ADMIN, HR_MANAGER | [upload](../src/modules/employees/transfer.controller.ts#L95) |
| POST | `/api/employees/data/directory` | Session · OWNER | [directory](../src/modules/employees/transfer.controller.ts#L201) |
| POST | `/api/employees/data/self` | Session | [personal](../src/modules/employees/transfer.controller.ts#L237) |
| POST | `/api/employees/data/link-owner` | Session · OWNER | [linkOwner](../src/modules/employees/transfer.controller.ts#L281) |

## Health

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| GET | `/api/health` | Handler checks | [getHealth](../src/modules/health/health.controller.ts#L9) |
| GET | `/api/health/database` | Handler checks | [checkDatabase](../src/modules/health/health.controller.ts#L17) |

## Overview

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| GET | `/api/overview` | Session | [get](../src/modules/health/overview.controller.ts#L12) |

## Leaves

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| POST | `/api/leaves` | Session | [createLeave](../src/modules/leaves/leaves.controller.ts#L50) |
| GET | `/api/leaves/my` | Session | [getMyLeaves](../src/modules/leaves/leaves.controller.ts#L61) |
| GET | `/api/leaves/balances/my` | Session | [myBalances](../src/modules/leaves/leaves.controller.ts#L94) |
| GET | `/api/leaves/balances/employee/:id` | Session · OWNER, ADMIN, HR_MANAGER | [employeeBalances](../src/modules/leaves/leaves.controller.ts#L104) |
| POST | `/api/leaves/balances/employee/:id` | Session · OWNER, ADMIN, HR_MANAGER | [allocate](../src/modules/leaves/leaves.controller.ts#L129) |
| GET | `/api/leaves/policies` | Session · OWNER, ADMIN, HR_MANAGER | [policies](../src/modules/leaves/leaves.controller.ts#L154) |
| PATCH | `/api/leaves/policies` | Session · OWNER, ADMIN, HR_MANAGER | [setPolicy](../src/modules/leaves/leaves.controller.ts#L163) |
| GET | `/api/leaves/reporting` | Session · OWNER, ADMIN, HR_MANAGER | [reporting](../src/modules/leaves/leaves.controller.ts#L180) |
| PATCH | `/api/leaves/reporting/:employeeId` | Session · OWNER, ADMIN, HR_MANAGER | [assignManager](../src/modules/leaves/leaves.controller.ts#L193) |
| GET | `/api/leaves/notifications` | Session | [notifications](../src/modules/leaves/leaves.controller.ts#L213) |
| PATCH | `/api/leaves/notifications/read-all` | Session | [readAll](../src/modules/leaves/leaves.controller.ts#L222) |
| PATCH | `/api/leaves/notifications/:id/read` | Session | [readNotification](../src/modules/leaves/leaves.controller.ts#L230) |
| GET | `/api/leaves` | Session · OWNER, ADMIN, HR_MANAGER, MANAGER | [getAllLeaves](../src/modules/leaves/leaves.controller.ts#L240) |
| PATCH | `/api/leaves/:id/review` | Session · OWNER, ADMIN, HR_MANAGER, MANAGER | [reviewLeave](../src/modules/leaves/leaves.controller.ts#L281) |
| PATCH | `/api/leaves/:id/cancel` | Session | [cancelLeave](../src/modules/leaves/leaves.controller.ts#L372) |

## Planning

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| GET | `/api/planning/:month` | Session | [report](../src/modules/leaves/planning.controller.ts#L87) |
| POST | `/api/planning/shift` | Session · OWNER, ADMIN, HR_MANAGER | [schedule](../src/modules/leaves/planning.controller.ts#L149) |
| POST | `/api/planning/shift/:id/edit` | Session · OWNER, ADMIN, HR_MANAGER | [editShift](../src/modules/leaves/planning.controller.ts#L191) |
| POST | `/api/planning/shift/:id/cancel` | Session · OWNER, ADMIN, HR_MANAGER | [cancelShift](../src/modules/leaves/planning.controller.ts#L201) |
| POST | `/api/planning/correction/:id` | Session | [request](../src/modules/leaves/planning.controller.ts#L257) |
| POST | `/api/planning/review/:id` | Session · OWNER, ADMIN, HR_MANAGER | [review](../src/modules/leaves/planning.controller.ts#L292) |
| POST | `/api/planning/region/:id` | Session · OWNER, ADMIN, HR_MANAGER | [region](../src/modules/leaves/planning.controller.ts#L343) |
| POST | `/api/planning/recurrence/:id` | Session · OWNER, ADMIN, HR_MANAGER | [recurrence](../src/modules/leaves/planning.controller.ts#L368) |
| POST | `/api/planning/credit` | Session · OWNER, ADMIN, HR_MANAGER | [credit](../src/modules/leaves/planning.controller.ts#L402) |

## Time

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| GET | `/api/time/regions` | Session · OWNER, ADMIN, HR_MANAGER | [regions](../src/modules/leaves/time.controller.ts#L87) |
| GET | `/api/time/calendar/:year` | Session | [calendar](../src/modules/leaves/time.controller.ts#L98) |
| POST | `/api/time/calendar/:year` | Session · OWNER, ADMIN, HR_MANAGER | [save](../src/modules/leaves/time.controller.ts#L138) |
| GET | `/api/time/attendance` | Session | [mine](../src/modules/leaves/time.controller.ts#L187) |
| POST | `/api/time/attendance/start` | Session | [start](../src/modules/leaves/time.controller.ts#L198) |
| POST | `/api/time/attendance/:id/end` | Session | [end](../src/modules/leaves/time.controller.ts#L207) |
| GET | `/api/time/team` | Session · OWNER, ADMIN, HR_MANAGER, MANAGER | [team](../src/modules/leaves/time.controller.ts#L227) |

## Payroll

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| GET | `/api/payroll/salaries` | Session · OWNER, ADMIN | [salaries](../src/modules/payroll/payroll.controller.ts#L15) |
| PATCH | `/api/payroll/salaries/:employeeId` | Session · OWNER, ADMIN | [setSalary](../src/modules/payroll/payroll.controller.ts#L22) |
| PATCH | `/api/payroll/adjustments/:id` | Session · OWNER, ADMIN | [change](../src/modules/payroll/payroll.controller.ts#L29) |
| GET | `/api/payroll/runs` | Session · OWNER, ADMIN | [runs](../src/modules/payroll/payroll.controller.ts#L35) |
| GET | `/api/payroll/runs/:id` | Session · OWNER, ADMIN | [run](../src/modules/payroll/payroll.controller.ts#L42) |
| POST | `/api/payroll/runs` | Session · OWNER, ADMIN | [preview](../src/modules/payroll/payroll.controller.ts#L49) |
| PATCH | `/api/payroll/runs/:id/refresh` | Session · OWNER, ADMIN | [refresh](../src/modules/payroll/payroll.controller.ts#L56) |
| PATCH | `/api/payroll/runs/:id/approve` | Session · OWNER, ADMIN | [approve](../src/modules/payroll/payroll.controller.ts#L63) |
| GET | `/api/payroll/payslips/my/:id/pdf` | Session | [download](../src/modules/payroll/payroll.controller.ts#L70) |
| GET | `/api/payroll/payslips/my` | Session | [payslips](../src/modules/payroll/payroll.controller.ts#L76) |

## Tenants

| Method | Endpoint | Declared controls | Handler |
| --- | --- | --- | --- |
| POST | `/api/tenants` | Handler checks · Throttled | [createTenant](../src/modules/tenants/tenants.controller.ts#L22) |
