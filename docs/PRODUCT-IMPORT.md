# Product page, CSV import and product search (version 1.3.0)

## What changed
1. The page and menu item "Customers and products" are now called **Product**. The Customers tab is still on that page,
   because test requests and customer-specific standards use customers.
2. **Product > Import products (CSV)** loads many products at once.
3. The product drop-down of the test request form is now a search box.

No database migration is needed. One new permission, `masters.import`, is added by the seed and given to the Super Admin.
The Super Admin can give it to another role on the Roles page.

## Files
| Area | Files |
|---|---|
| Backend, new | `modules/masters/product-import.rules.ts`, `modules/masters/product-import.service.ts`, `tests/product-import.test.ts` |
| Backend, changed | `masters.routes.ts`, `masters.validation.ts`, `requests.{routes,controller,service,validation}.ts`, `config/permissions.ts`, `docs/openapi.ts`, `package.json` |
| Frontend, new | `components/ProductPicker.tsx`, `pages/ProductImportPage.tsx` |
| Frontend, changed | `pages/MastersPage.tsx`, `pages/RequestFormPage.tsx`, `App.tsx`, `i18n/translations.ts`, `index.css`, `package.json` |

## API
| Method and path (under `/api/v1`) | Permission | Notes |
|---|---|---|
| `POST /products/import/preview?mode=skip\|update` | masters.view + masters.import | multipart field `file`; saves nothing |
| `POST /products/import?mode=...&sha256=...` | masters.view + masters.import | saves all rows or none |
| `GET /test-requests/product-options?q=` | requests.create | active products, at most 20, plus `more` |

`GET /test-requests/options` no longer returns the product list. Update backend and frontend together.

## CSV rules
| Column | Required | Rules |
|---|---|---|
| `product_code` (or `code`, `Product code`) | Yes | 2 to 40 characters: letters, numbers, single spaces and `- _ . /`. Saved in capitals |
| `product_name` (or `name`) | No | 2 to 160 characters. A new product without a name gets its code as the name |
| `category` (or `Reference standard`) | No | At most 80 characters |
| `status` | No | `ACTIVE` or `INACTIVE`. A new product is ACTIVE when empty |

* `Sr.no` and `Remark` columns are ignored. Any other column is refused.
* CSV UTF-8, comma or semicolon, at most 1 MB and 5000 rows.
* Rows with the same code become one product. Their categories are joined with `; `. Two different names or statuses are an error.
* Saved codes (compared without regard to capitals) are kept by default. In "update" mode only filled cells that differ are saved.
* If any row has an error, nothing is imported. The file must be the one that was previewed (SHA-256 check).
* Each created or changed product and the import itself are written to the audit trail. The file is not stored on disk.
* Codes with spaces are now also accepted in the New product and Edit forms.

## Seed data
`npm run db:seed` adds the permission. No sample products are added.

## Update steps (Windows PowerShell)
Stop the running backend and frontend (Ctrl+C), extract the ZIP over the project folder, then:

    cd "C:\Software_project\TestLab Management System\backend"
    npm run db:seed
    npm test
    npm run dev

In a second window:

    cd "C:\Software_project\TestLab Management System\frontend"
    npm run build
    npm run dev

Sign out, sign in again (so the new permission is loaded) and press Ctrl+F5.

## Testing steps
1. As Super Admin open **Master data > Product**. The "Import products (CSV)" button is visible.
2. Choose your CSV. Check the counts. Nothing is saved yet. Select **Import**.
3. Choose the same file again: every product is "Kept as saved" and the Import button is disabled.
4. Sign in as Lab Manager: the import button is hidden and `/masters/import` shows "not allowed".
5. New test request: type part of a code, choose with the mouse or with the arrow keys and Enter, save the draft.
6. Type text without choosing and select Save draft: the form asks you to choose a product.
7. Edit that draft: the product is already filled in.
8. Set a product to Inactive: it no longer appears in the search.

## Deployment
Same as `docs/DEPLOYMENT.md`: rebuild both parts and run the seed once. No new environment variables or packages.
