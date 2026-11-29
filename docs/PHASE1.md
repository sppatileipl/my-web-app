# Phase 1 reference

## Database
Migration: `backend/prisma/migrations/20261128000000_phase1_auth/migration.sql`
Tables: departments, roles, permissions, role_permissions, users, plus refresh_tokens,
password_reset_tokens and audit_logs. The other project tables arrive in their own phases.
Join table `role_permissions` uses a composite key. `audit_logs` is append-only, so it has no `updated_at`.
Each user has one role. There are seven fixed roles; their permissions are editable.

## API (base `/api/v1`)
| Method | Path | Permission |
|---|---|---|
| POST | /auth/login, /auth/refresh, /auth/logout, /auth/forgot-password, /auth/reset-password | public (refresh and logout use the cookie) |
| GET, POST, PATCH | /auth/me, /auth/change-password, /auth/preferences | signed in |
| GET | /users, /users/:id | users.view (own department unless users.view_all) |
| POST, PATCH, DELETE | /users, /users/:id, /users/:id/status, /users/:id/reset-password | users.manage |
| GET | /departments | departments.view |
| POST, PATCH, DELETE | /departments, /departments/:id | departments.manage |
| GET | /roles | users.view or roles.view |
| GET | /roles/permissions | roles.view |
| PUT | /roles/:id/permissions | roles.manage |
| GET | /audit-logs | audit.view |

`GET /api/health` is public. The audit trail screen is scheduled for Phase 10; its API exists now.

## Frontend pages
Login, Forgot password, Reset password, Change password (forced for temporary passwords),
Home, Users, Departments, Roles and permissions. Menus and actions follow permissions.
English and Marathi interface labels; please have a Marathi speaker review the wording.
Server error messages, role names and permission descriptions are English only.
Lists have search, filters, sorting and pagination; Users and Departments export CSV.
The admin dashboard and global search come with the data they report on in later phases.

## Validation
| Input | Rule |
|---|---|
| Email | valid, lower-cased, max 160, unique among non-deleted users |
| Password | 10+ chars, max 72 bytes, upper, lower, number, special; change must differ |
| Full name | 2 to 120 characters |
| Employee code | optional, max 30, unique ignoring case |
| Department | required for Department Requester and Department Head; must be active when assigned |
| Department code | 2 to 20 of A-Z, 0-9, - and _; code and name unique |
| Lists | pageSize 1 to 100, search max 100, sort field from a fixed list |
| Bodies | unknown fields rejected; JSON limited to 100 KB |

## Security behaviour
- bcrypt cost 12. Access token 15 minutes, held in memory. Refresh token in an HttpOnly,
  SameSite=Strict cookie; hashed in the database, single use, replay revokes the session.
- Session length is fixed at 7 days from sign-in.
- User, role and permissions are re-read on each request.
- Without `users.view_all`, both viewing and managing users are limited to the actor's own department.
- 5 wrong passwords lock an account for 15 minutes. An administrator password reset or reactivation unlocks it.
- Temporary passwords can only be used to change the password (enforced by the API).
- No one can deactivate, delete or change the role of their own account; the last active
  Super Admin is protected; delegated managers cannot grant more than they hold.

## Default permissions
| Role | Permissions |
|---|---|
| Super Admin | all |
| Lab Manager | users.view, users.view_all, departments.view, audit.view |
| Lab Engineer / Test Operator | departments.view |
| QA Engineer | departments.view |
| Department Requester | departments.view |
| Department Head | users.view, departments.view |
| Auditor | users.view, users.view_all, roles.view, departments.view, audit.view |

## Folder structure
```
.env.example
.gitignore
README.md
backend/.dockerignore
backend/.env.example
backend/Dockerfile
backend/package.json
backend/prisma/migrations/20261128000000_phase1_auth/migration.sql
backend/prisma/migrations/migration_lock.toml
backend/prisma/schema.prisma
backend/prisma/seed.ts
backend/src/app.ts
backend/src/config/env.ts
backend/src/config/permissions.ts
backend/src/docs/openapi.ts
backend/src/lib/context.ts
backend/src/lib/errors.ts
backend/src/lib/http.ts
backend/src/lib/mailer.ts
backend/src/lib/password-policy.ts
backend/src/lib/prisma.ts
backend/src/lib/tokens.ts
backend/src/middleware/auth.ts
backend/src/middleware/error.ts
backend/src/modules/audit/audit.routes.ts
backend/src/modules/audit/audit.service.ts
backend/src/modules/audit/audit.validation.ts
backend/src/modules/audit/redact.ts
backend/src/modules/auth/auth.controller.ts
backend/src/modules/auth/auth.repository.ts
backend/src/modules/auth/auth.routes.ts
backend/src/modules/auth/auth.service.ts
backend/src/modules/auth/auth.validation.ts
backend/src/modules/departments/departments.routes.ts
backend/src/modules/departments/departments.service.ts
backend/src/modules/departments/departments.validation.ts
backend/src/modules/roles/roles.routes.ts
backend/src/modules/users/users.controller.ts
backend/src/modules/users/users.policy.ts
backend/src/modules/users/users.repository.ts
backend/src/modules/users/users.routes.ts
backend/src/modules/users/users.service.ts
backend/src/modules/users/users.validation.ts
backend/src/server.ts
backend/tests/rules.test.ts
backend/tests/validation.test.ts
backend/tsconfig.json
docker-compose.yml
docs/PHASE1.md
frontend/.dockerignore
frontend/Dockerfile
frontend/index.html
frontend/nginx.conf
frontend/package.json
frontend/postcss.config.js
frontend/src/App.tsx
frontend/src/components/DataTable.tsx
frontend/src/components/Layout.tsx
frontend/src/components/ui.tsx
frontend/src/i18n/translations.ts
frontend/src/index.css
frontend/src/lib/api.ts
frontend/src/lib/auth.tsx
frontend/src/lib/csv.ts
frontend/src/main.tsx
frontend/src/pages/AuthPages.tsx
frontend/src/pages/DepartmentsPage.tsx
frontend/src/pages/HomePage.tsx
frontend/src/pages/RolesPage.tsx
frontend/src/pages/UsersPage.tsx
frontend/tailwind.config.js
frontend/tsconfig.json
frontend/vite.config.ts
docs/PHASE1.md
docs/TESTING.md
```
