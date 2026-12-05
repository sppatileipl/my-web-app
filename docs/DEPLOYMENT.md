# Deployment

Two ways to run TestLab for daily use. `npm run dev` is for development only.

## Before real use (both ways)
- [ ] New database password and a new `JWT_ACCESS_SECRET` (at least 32 random characters). Never reuse a value
      that was ever typed or pasted into a chat, email or ticket.
- [ ] `SEED_ADMIN_PASSWORD` and `SEED_DEMO_PASSWORD` empty. Change the administrator password in the application.
- [ ] Deactivate demo and test users. Do not use a database full of test data as the real one: audit entries
      and issued reports cannot be removed. Start with a new, empty database.
- [ ] HTTPS, with `COOKIE_SECURE=true`.
- [ ] `APP_URL` set to the address users type. It is used in QR codes and password-reset links.
      Labels printed with an old address must be printed again.
- [ ] Scheduled backups to another disk or computer, and **one test restore** completed.
- [ ] Quality Manager approval of the report texts (Settings), test templates and report layout.

**About HTTP:** without HTTPS, passwords and sign-in tokens travel unencrypted on the network. Use plain HTTP
only for a short trial on a trusted network. `COOKIE_SECURE=false` is needed for sign-in to stay active over
HTTP.

## A. One Windows computer (without Docker)
The backend serves both the API and the screens on one port.

1. Build:
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm install
   npm run build
   cd ..\backend
   npm install
   npm run build
   npm run db:migrate
   npm run db:seed
   ```
   For a **new, empty** database the first seed needs an administrator: before it, set `SEED_ADMIN_EMAIL` and
   `SEED_ADMIN_PASSWORD` in `backend\.env`; after it, clear the password.
2. Edit `backend\.env` (never share this file):
   ```
   NODE_ENV=production
   SERVE_FRONTEND_DIR=../frontend/dist
   APP_URL=http://COMPUTER-NAME:4000
   COOKIE_SECURE=false      # true when served over HTTPS
   TRUST_PROXY=0            # 1 when one HTTPS reverse proxy is in front
   ```
3. Start, from the `backend` folder (the folder matters: files are found relative to it):
   ```powershell
   npm start
   ```
4. Open `http://localhost:4000`. Check `http://localhost:4000/api/health` shows `ok`.
5. Other computers: allow TCP port 4000 in Windows Firewall for the **private/domain** network only. Do not
   open it to the internet.
6. HTTPS: ask your IT team to put a reverse proxy (IIS, Caddy or nginx) with a company certificate in front,
   forwarding to port 4000. Then set `APP_URL=https://...`, `COOKIE_SECURE=true`, `TRUST_PROXY=1`, and block
   port 4000 from other computers.
7. Start automatically: Task Scheduler, **Create Task**, trigger *At startup*, "Run whether user is logged on
   or not", using an account without administrator rights that can read the project folder and write to the
   upload folder. Program: the full path of `npm.cmd`; arguments: `start`; **Start in:** the backend folder.
   Clear "Stop the task if it runs longer than". Restart the computer and check the health address.

To develop again, set `NODE_ENV=development`, remove `SERVE_FRONTEND_DIR`, restore the old `APP_URL`.
Run only one backend at a time (port 4000).

## B. Docker
1. In the project root, create `.env` (not in Git):
   ```
   POSTGRES_PASSWORD=<new password, letters and digits>
   JWT_ACCESS_SECRET=<new random value>
   APP_URL=https://testlab.your-company.example
   COOKIE_SECURE=true
   TRUST_PROXY=1
   ```
   For a trial over HTTP: `APP_URL=http://localhost:8080`, `COOKIE_SECURE=false`.
2. `docker compose up -d --build`
3. First run only: set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env`, run
   `docker compose up -d`, then `docker compose exec backend npm run db:seed`. Then remove both lines and run
   `docker compose up -d` again. After later upgrades run only the seed command.
4. `docker compose ps` should show the backend as *healthy*. The application is on port 8080 (`WEB_PORT`).
5. The HTTPS proxy is not part of this project. With a second proxy in front of the included nginx, set
   `TRUST_PROXY=2` so that the audit trail records the user's address, and check an audit entry.

## Backup
Windows without Docker:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\backup.ps1 -Destination "D:\TestLab-Backups"
```
It saves the database and uploaded files into a new dated folder. For a nightly scheduled task, create
`%APPDATA%\postgresql\pgpass.conf` for the Windows account that runs the task, with one line
`localhost:5432:testlab:testlab:PASSWORD`, and limit who can read it. The script does not delete old
backups: watch the disk space. Copy backups to another computer. Keep `backend\.env` separately and securely.

Docker (in the project root):
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\backup-docker.ps1 -Destination "D:\TestLab-Backups" -KeepLast 14
```
It runs `pg_dump` inside the database container (no password needed), checks the dump can be read, and
copies it and the uploaded files into a new dated folder. `-KeepLast 14` keeps the newest 14 backups; leave it
out to keep all of them.

### Nightly backups
From an administrator PowerShell in the project root, run once:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\register-backup-task.ps1 -Destination "D:\TestLab-Backups"
```
Add `-Docker -KeepLast 14` for a Docker install, and `-At 23:00` for another time (default 01:30). It creates the
Windows task "TestLab nightly backup", which writes its output to `backup-task.log` in the destination. Run
`Start-ScheduledTask -TaskName 'TestLab nightly backup'` once and check that a new dated folder appears.

### Check the stored files
```powershell
cd backend
npm run verify:files
```
It checks every stored report file, issued PDF, attachment and certificate against the SHA-256 recorded in the
database, and lists any that are missing or changed. Run it after a restore and from time to time; it exits
with an error when a file fails, so it can also be scheduled.

## Restore (practise on a spare database first)
Restoring over the live database destroys newer data. Restore into a **new, empty** database:
1. Stop the backend.
2. In `psql` as the PostgreSQL administrator: `CREATE DATABASE testlab_restore OWNER testlab;`
3. `& "C:\Program Files\PostgreSQL\16\bin\pg_restore.exe" -U testlab -h localhost -d testlab_restore --no-owner --exit-on-error "D:\...\database.dump"`
4. Copy the backed-up `uploads` folder to a new folder.
5. Point `DATABASE_URL` and `UPLOAD_DIR` in `backend\.env` to the restored database and folder, start the
   backend, sign in, and open an issued report and an attachment.

## Upgrades
Back up, stop the application, replace the code, `npm install` (both folders), `npm run build` (both),
`npm run db:migrate`, `npm run db:seed`, start, check the health address and sign in.

## Audit trail protection
The database rejects update, delete and truncate on the audit table. A person with the database owner's or
administrator's password can still remove that protection. Limit who knows these passwords, and keep backups
where application users cannot change them. For stronger separation, IT can run the application with a
database account that does not own the tables.
