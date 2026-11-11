# Agro-Connect Market

Agro-Connect Market is a Nigerian marketplace focused exclusively on grains and legumes.

## Development stages

1. Project initialization and folder structure
2. MySQL database creation and configuration
3. Homepage design and frontend development
4. Node.js and Express backend configuration
5. Registration, login, and session-based authentication
6. Seller dashboard and product management
7. Marketplace search and filtering
8. Buyer dashboard and inquiries
9. Administrator dashboard
10. Testing, security, and responsive design

Stages 1 through 9 are in place: project scaffold, MySQL schema and connection pool, responsive homepage, Express server, session-based account authentication, seller product management, marketplace search and filtering, buyer-seller purchase inquiries, and administrator tools.

## Requirements

- Node.js 20 or newer
- MySQL 8.0.16 or newer (for enforced `CHECK` constraints)

No PHP backend is used or planned.

## Database setup

1. Install the Node.js dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set your local MySQL credentials.
3. Generate a session secret with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"` and set it as `SESSION_SECRET` in `.env`.
4. Create the database tables and allowed category records by importing `database/schema.sql` with the MySQL CLI or a database management tool.
5. Start the application with `npm start`.
6. Check the process health at `http://127.0.0.1:3000/api/health`.

The schema creates no users or products. The only inserted rows are the ten permitted product categories. Create the first administrator by running `npm run seed:admin`. Set `ADMIN_PASSWORD` in `.env` to a password of at least 16 characters, or leave it unset to generate a secure one-time password that the seed command prints only when creating the account. The seed uses `admin@agroconnect.com`, hashes the password with bcrypt, never changes an existing account's role or password, and refuses to promote a customer with the same email. To change the password of an existing administrator, set `ADMIN_PASSWORD` in `.env` and run `npm run set:admin-password`; remove the variable from `.env` afterward if you do not want to keep the plaintext password there. Public registration always creates neutral customer accounts, and customers can both buy and sell. When upgrading an existing database, apply `database/migrations/002_dual_role_customers.sql` once to convert existing buyer/seller accounts to customers without changing their user IDs or listings.

The homepage is served by Express. Featured listings come from the live marketplace API and show the required empty state when no seller products are available; no example products are generated. Registration and login use bcrypt password hashing, CSRF-protected requests, rate limits, and MySQL-backed sessions. The session table is created by `database/schema.sql`.

Authenticated customers can switch between `/buyer/dashboard` and `/seller/dashboard` without signing in again. The seller dashboard manages only the current customer's listings; new and edited listings enter the pending review state. Product images are limited to JPEG, PNG, and WebP files up to 5 MB and are signature-checked before storage.

The public marketplace is available at `/marketplace`; it searches only approved, available products from active sellers. Search supports category, grains/legumes group, state or LGA, minimum and maximum Naira price, sorting, and pagination. Featured listings and product detail pages use live MySQL records; there are no seeded or generated products.

The buyer dashboard includes live marketplace browsing with search, category, location, price, sorting, and pagination filters, as well as purchase inquiry history. Customers can send CSRF-protected inquiries from an approved product page and review/respond to inquiries for their own listings from the seller dashboard. Inquiry creation verifies current product availability and prevents contacting your own listings; inquiry lists are scoped to the signed-in account.

The existing MySQL `notifications` table backs the in-app notification bell on buyer, seller, and admin dashboards. The app creates notifications in the same database transaction as product submissions, admin approval/rejection, inquiry creation, and seller responses. Authenticated users can view their own paginated notification history, see unread counts, mark one notification read, or mark all as read through `/api/notifications`; row ownership is enforced in every query. Dashboard bells poll every 30 seconds while the page is visible and link to the relevant inquiry, listing, or admin review section.

For a database created before seller responses were added, apply `database/migrations/001_add_seller_response.sql` once. New databases receive this column from `database/schema.sql`. The migration assumes the database is named `agro_connect_market`.

For an existing database, apply `database/migrations/003_preserve_inquiries_on_account_deletion.sql` once before deploying account deletion. It snapshots inquiry participant names and allows historical inquiries and seller responses to remain after a participant account is permanently deleted.

Administrators created by the seed command can sign in through the shared login page and are redirected to `/admin/dashboard`. Only authenticated administrators can access the existing `views/admin-dashboard.html` and admin-only APIs; authenticated customers receive HTTP 403 for administrative pages and APIs. The dashboard loads live customer and product-status counts and refreshes the overview every minute while visible. The APIs also provide recent activity, searchable and paginated user and listing management, user account activation/deactivation (the final active administrator is protected), product approval/rejection/removal, and activation controls for the existing ten allowed categories. New seller listings are pending by default; only approved and available products appear in buyer/public marketplace results.

HTML pages use relative links to their `.html` pages so navigation works when Live Server opens the `public` folder as its web root or when the whole workspace is the root. Product detail links use `product.html?id=...`, while Express redirects older `/marketplace/product/:id` URLs to the same page. Live Server provides static page previews and navigation only; it does not run Express, authentication, or database APIs. Use `npm start` and open `http://127.0.0.1:3000` for live listings, account registration/login, inquiries, and working dashboard actions.
