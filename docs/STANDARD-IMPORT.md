# Test standards CSV import (version 1.4.0)

**Master data > Test Master > Standards > Import standards (CSV)** loads many standards at once.
It works like the product import (`docs/PRODUCT-IMPORT.md`): preview first, nothing is saved until you select Import,
and if any row has an error nothing is imported. The page is shared code (`components/CsvImport.tsx`).

No database migration. One new permission, `testmaster.import`, is added by `npm run db:seed` and given to the Super Admin only.

## API (under `/api/v1`)
| Method and path | Permission |
|---|---|
| `POST /test-standards/import/preview?mode=skip\|update` | testmaster.view + testmaster.import |
| `POST /test-standards/import?mode=...&sha256=...` | testmaster.view + testmaster.import |

## CSV columns
| Column | Required | Rules |
|---|---|---|
| `standard_number` (or `Reference standard`, `standard`, `code`) | Yes | 2 to 60 characters, spaces allowed. Compared without regard to capitals and extra spaces |
| `body` | No | IS, IEC, ISO, ASTM, UL, CUSTOMER or OTHER. Empty: taken from the start of the number (IEC-60320 gives IEC, JSS-52710 gives OTHER) |
| `title` (or `name`) | No | 2 to 250 characters. Empty: the number is used as the title |
| `edition` | No | At most 40 characters |
| `customer_code` | No | Code of an active customer. Only for body CUSTOMER |
| `status` | No | ACTIVE or INACTIVE |

`Sr.no` and `Remark` columns are ignored. CSV UTF-8, at most 1 MB and 2000 rows.
Saved standards are kept by default. In "update" mode only filled cells that differ are saved.
Each created or changed standard and the import are written to the audit trail.

## Update steps
Stop the running backend and frontend, extract the ZIP over the project folder, then:

    cd "C:\Software_project\TestLab Management System\backend"
    npm run db:seed
    npm test
    npm run dev

    cd "C:\Software_project\TestLab Management System\frontend"
    npm run build
    npm run dev

Sign out, sign in again and press Ctrl+F5.

## Testing steps
1. As Super Admin open Test Master > Standards. "Import standards (CSV)" is visible.
2. Choose `Standards_import.csv`, check the 12 rows and their bodies, then select Import.
3. Choose the same file again: all rows are "Kept as saved".
4. As Lab Manager the button is hidden.
5. Add a test method: the new standards appear in its Standard list.
