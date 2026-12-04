# UI polish: grouped menu and cleaner look (version 1.1.0)

Frontend only. No database, API, permission, `.env` or library change.

## What changed
- **Menu in groups:** Testing, Reports, Equipment, Master data, Administration, with Dashboard and Settings as
  direct links. One group is open at a time; the group of the open page opens by itself.
  Users see only permitted items. A group with one permitted item is shown as a direct link.
  Notifications are opened from the bell.
- **Top bar:** location (group / page), bell, and an account menu with language, change password, sign out.
- **Small screens:** the menu is a drawer; it closes after a choice, on Escape or on a tap outside.
- **Look:** colours built around the blue of the logo, logo in the menu and browser tab, system fonts,
  rounded cards, accent on dashboard cards, striped tables with a heading that stays visible, `*` on required
  fields (browsers that support the CSS `:has` selector).
- Report PDFs are **not** changed.

## Files
`frontend/`: `index.html`, `tailwind.config.js`, `package.json` (version only), `src/index.css`,
`src/i18n/translations.ts`, `src/components/{Layout,DataTable,Kpi}.tsx` (changed),
`src/components/{menu.ts,Icon.tsx,Sidebar.tsx,UserMenu.tsx,LanguageSwitch.tsx}` (new).
The menu is defined in one place, `components/menu.ts`. A menu entry only hides links; the API enforces access.

## Upgrade (Windows)
Needs Phase 10. Copy the project folder first. Stop the frontend, extract the ZIP into the project folder,
replace files, then:
```powershell
cd "C:\Software_project\TestLab Management System\frontend"
npm run build
npm run dev
```
Because `tailwind.config.js` changed, restart `npm run dev`, then reload with Ctrl+F5. The backend can keep running.
**Production:** run `npm run build` again and restart as in `DEPLOYMENT.md` (Docker: `docker compose up -d --build web`).
**Going back:** restore the folder copy.

## Test
| # | Step | Expected |
|---|---|---|
| 1 | Super Admin signs in | Dashboard, five groups, Settings |
| 2 | Open Testing, then Equipment | Only one group open |
| 3 | Open each menu item | Correct page; item highlighted; location shown on top |
| 4 | Open a request, then the page name on top | Back to the list |
| 5 | Sign in as each other role | Only permitted items |
| 6 | Account menu | Language, password, sign out work; Escape closes |
| 7 | Narrow window or phone | Drawer opens and closes; no sideways page scroll |
| 8 | Long list | Table heading stays while scrolling inside the table |
| 9 | Marathi | Menu in Marathi |
| 10 | Print a sample label | Only the label prints, as before |

## How this was checked, and what was not
The menu, top bar, dashboard card, table and sample form were rendered in Chromium with invented data and
stand-ins for routing, sign-in and server data. Open/close, account menu, Escape, drawer, a Department
Requester's menu and Marathi were tried there. That preview used the installed React 19 and Tailwind 4; the
project uses React 18 and Tailwind 3. **Not run:** the project's own frontend build, the real screens with the
server, other browsers, real phones, label printing. Type checking was partial.
