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

## Netlify deployment

This project remains an Express application. The Netlify deployment uses **Netlify Server**, which runs the existing Express app and preserves its route, session, and CSRF middleware; it does not convert the API to separate functions or alter the frontend API URLs. Netlify Server is currently in Early Access and is limited to eligible credit-based plans and Enterprise plans with credits enabled. It requires Node.js 24 or newer. If your Netlify account cannot use Netlify Server, this configuration will not deploy there; moving to Functions would require a separately assessed adapter and would not provide the same long-lived server behavior.

The root `netlify.toml` selects the `public` directory for CDN-hosted static assets, includes the protected dashboard HTML files in the server bundle, and selects the Frankfurt server region. Forced rewrites send the published buyer/seller dashboard HTML paths through their authenticated Express routes instead of allowing Netlify's static CDN to bypass authorization. Frontend API requests already use same-origin relative URLs and need no API host change. Local development continues to use `npm start` and `server.js`.

Configure these values in Netlify's environment-variable settings (available to the server runtime), not in `netlify.toml`:

- `NODE_ENV=production`
- `SESSION_SECRET`: at least 32 bytes of cryptographically random data; use a different value from local development.
- Either `MYSQL_URL` as a complete `mysql://user:password@host:port/database` connection URL, or the individual `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`, `MYSQL_USER`, and `MYSQL_PASSWORD` variables. URL-encode special characters in the username or password. If `MYSQL_URL` is set, it takes precedence over the individual connection variables.
- Keep `MYSQL_SSL=true` in production to protect database credentials in transit. Set `MYSQL_SSL_CA` to its PEM certificate when the host uses a non-default CA; encode line breaks as `\n`. For a temporary test with no real credentials or data only, `MYSQL_SSL=false` requires the additional opt-in `MYSQL_SSL_ALLOW_INSECURE_TEST=true`; this sends database traffic unencrypted, so remove the opt-in and restore `MYSQL_SSL=true` immediately after testing.
- `MYSQL_CONNECTION_LIMIT`: optional, defaults to 5 connections per server instance. Netlify Server can run multiple instances, so allow for up to 15 connections on plans capped at three instances and confirm your provider's connection limit.
- `IMAGE_STORAGE=s3`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` for persistent product images. Set `S3_ENDPOINT` to the Backblaze B2 S3-compatible endpoint (for example, `https://s3.<region>.backblazeb2.com`); it is optional for AWS S3.
- `ADMIN_PASSWORD` is only needed when running the admin seeding or password-reset scripts. Do not expose it in frontend/build variables or run a password-generating seed command in a build log.

Uploaded images are validated in memory by Multer (JPEG, PNG, or WebP, up to 5 MB) and stored locally only when `IMAGE_STORAGE=local`. Netlify's deploy filesystem is read-only except for temporary instance-local disk, so local uploads are not a persistent deployment option. With `IMAGE_STORAGE=s3`, uploads and removals use the configured private S3-compatible bucket. Product image references are stored as `s3://<bucket>/<key>` and converted to 15-minute presigned GetObject URLs when returned by the API; the image host is added to the existing Content Security Policy. Restrict credentials to the required bucket operations. Existing database rows that point to `/uploads/...` need their image files copied to persistent storage and their `product_images.image_path` values updated as a separate migration before deployment.

Before deploying, create the external MySQL database, apply `database/schema.sql` to a new database or apply the outstanding migrations to an existing one, and ensure the `sessions` table exists. Keep MySQL and the image bucket outside the Netlify deploy so both survive restarts and new deploys. Run `npm run seed:admin` or `npm run set:admin-password` securely from a trusted shell with production database access, not as a deployment build step. Netlify injects its own `PORT`; `HOST` is only used by local `server.js`.
