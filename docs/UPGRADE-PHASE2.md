# Upgrade from Phase 1 to Phase 2 (Windows)

Your `.env`, database data and `node_modules` are not in the update package and are kept.
No `.env` change is needed; uploads default to `backend\storage\uploads`.

1. Stop both servers (Ctrl+C in both windows). Prisma cannot regenerate while the backend runs.
2. Back up the project folder, and the database:
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U testlab -h localhost -Fc -f "$env:USERPROFILE\Documents\testlab-before-phase2.dump" testlab
   ```
3. Extract the update ZIP into the project folder and choose to replace existing files.
   If you edited any source file yourself, merge that change again afterwards.
4. Backend:
   ```powershell
   cd "C:\Software_project\TestLab Management System\backend"
   npm install
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   npm run typecheck
   npm test
   npm run dev
   ```
5. Frontend (second window):
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm run build
   npm run dev
   ```
6. Sign out and sign in again so the new menu items appear.

The seed adds the new permissions to the roles and keeps your earlier role changes.
It does not need `SEED_ADMIN_PASSWORD` once a Super Admin exists.
Do not run `npm audit fix --force` or upgrade Prisma to a new major version.
