# Upgrade from Phase 3 to Phase 4 (Windows)

First confirm that Phase 3 passes `npm run typecheck`, `npm test` (backend) and `npm run build` (frontend).
`.env`, the database, uploads and `node_modules` are not in the update package.
No new libraries and no required `.env` change.

1. Stop both servers (Ctrl+C). On Windows a running backend can stop `db:generate`.
2. Back up the project folder (it includes `backend\storage\uploads`) and the database:
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U testlab -h localhost -Fc -f "$env:USERPROFILE\Documents\testlab-before-phase4.dump" testlab
   ```
3. Extract the ZIP into the project folder and replace existing files. Merge any edits of your own.
4. Optional, for a trial only: add `SEED_SAMPLE_EQUIPMENT=true` to `backend\.env` to create five demo machines.
5. Backend, one command at a time:
   ```powershell
   cd "C:\Software_project\TestLab Management System\backend"
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   npm run typecheck
   npm test
   npm run dev
   ```
   Expected: migration `20261128300000_phase4_equipment` applied, and 33 tests passing.
6. Frontend, second window:
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm run build
   npm run dev
   ```
7. Sign out and sign in again. Equipment, Calibration and Maintenance appear for lab roles.

## Docker
`docker compose up -d --build`, then `docker compose exec backend npm run db:seed`.

## Going back
Stop the servers, restore the project folder backup, and restore the database backup into an empty database.

Do not run `npm audit fix --force` or upgrade Prisma to a new major version.
