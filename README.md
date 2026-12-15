# PeopleOS — AI-First Virtual HR for Startups

PeopleOS is a subscription-based, multi-tenant HR SaaS platform designed for Indian startups and small businesses. It aims to automate routine HR workflows so founders and HR generalists can manage people operations efficiently.

## Product Vision

PeopleOS aims to simplify HR operations through:
- Employee lifecycle management
- Centralized employee records
- Multi-tenant company management
- AI-assisted HR policy and employee support
- Automated routine HR workflows

**Product principle:** AI may answer HR policy questions and prepare routine actions. Sensitive actions—including payroll release, salary changes, hiring and firing decisions, and disputed approvals—require authorization and human approval.

## Tech Stack

| Layer | Technology |
|---|---|
| Backend API | NestJS + TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Frontend (planned) | React + TypeScript + Tailwind CSS |
| Background Jobs (planned) | Redis + BullMQ |
| Containerization (planned) | Docker Compose |
| CI/CD (planned) | GitHub Actions |

## Current Development Status

**Phase 1 — Backend Foundation and Core APIs**

Implemented:
- NestJS backend scaffold
- PostgreSQL database integration
- Prisma ORM integration
- Database health check
- Multi-tenant company creation
- Employee creation API
- Employee listing API
- Duplicate employee validation
- Database constraint error handling

Runtime-tested:
- API health endpoint
- Database connectivity endpoint
- Tenant creation
- Employee creation
- Duplicate employee handling
- Employee listing

In progress:
- Employee update API
- Further employee lifecycle functionality

Planned:
- Employee deletion and lifecycle operations
- Authentication and authorization
- Frontend development
- AI-powered HR assistant
- Background jobs
- Docker Compose
- CI/CD pipeline

## API Endpoints

Base URL: `http://localhost:3000/api`

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Check API health |
| GET | `/health/database` | Check database connectivity |
| POST | `/tenants` | Create a company/tenant |
| POST | `/employees` | Create an employee |
| GET | `/employees?tenantId={tenantId}` | List employees for a company |

### Example: Create an Employee

```bash
curl -X POST http://localhost:3000/api/employees \
  -H "Content-Type: application/json" \
  -d '{
    "tenantId": "YOUR_TENANT_ID",
    "employeeCode": "EMP001",
    "fullName": "Rah