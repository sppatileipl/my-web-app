# Upgrade from Phase 2 to Phase 3 (Windows)

First confirm that Phase 2 passes `npm run typecheck`, `npm test` (backend) and `npm run build` (frontend).
`.env`, the database, uploads and `node_modules` are not in the update package. No `.env` change is required.

1. Stop both servers (Ctrl+C).
2. Back up the project folder (it includes `backend\storage\uploads`) and the database:
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U testlab -h localhost -Fc -f "$env:USERPROFILE\Documents\testlab-before-phase3.dump" testlab
   ```
3. Extract the ZIP into the project folder and replace existing files. Merge any edits of your own.
4. Backend, one command at a time:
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
5. Frontend, second window. `npm install` is not needed.
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm run build
   npm run dev
   ```
6. Sign out and sign in again.

Do not run `npm audit fix --force` or upgrade Prisma to a new major version.
