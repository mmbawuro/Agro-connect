# Agro Connect System Test Report

**Test date:** 2026-11-09  
**Environment:** Local Express application and configured MySQL database  
**Scope:** Authentication, seller listings, product moderation, marketplace, inquiries, database integrity, security controls, and responsive layouts.

## Summary

- **Automated tests:** 33 passed, 0 failed.
- **JavaScript syntax checks:** Passed.
- **End-to-end workflow checks:** 27 passed, including cleanup of all temporary accounts, listings, inquiries, and uploaded images.
- **Responsive layout checks:** Homepage and buyer, seller, and admin dashboards had no horizontal overflow at desktop, tablet, or mobile viewport sizes.
- **Confirmed application bugs:** None found during this test pass; no code fixes were necessary.

## Test results

| Test performed | Expected result | Actual result | Status |
|---|---|---|---|
| Customer registration with a submitted `admin` role | Account is created as a customer | Registration returned `customer` | PASS |
| Duplicate email registration | Request is rejected without another user | API returned HTTP 409 | PASS |
| Short password registration | Password below minimum is rejected | API returned HTTP 400; validator tests also passed | PASS |
| Login with incorrect credentials | Authentication is denied | API returned HTTP 401 | PASS |
| Registration/login session persistence | Authenticated account is returned on subsequent requests | `/api/auth/me` returned the matching user | PASS |
| Logout | Session is invalidated | Logout returned HTTP 204; `/api/auth/me` then returned HTTP 401 | PASS |
| Missing or incorrect CSRF token | State-changing request is rejected | Both requests returned HTTP 403 | PASS |
| Unauthenticated admin dashboard access | Redirect to login with intended destination | Redirected to login with `/admin/dashboard` preserved | PASS |
| Admin login and dashboard | Admin can use shared login and access the existing dashboard | Temporary admin test account received HTTP 200 on the dashboard | PASS |
| Customer access to admin pages and APIs | Customer is denied access | Dashboard and admin APIs returned HTTP 403 | PASS |
| Product upload and image | Valid listing fields/image are saved and status defaults to pending | JPEG upload returned HTTP 201 and `pending`; uploaded image returned HTTP 200 | PASS |
| Seller listing ownership | Customer sees and changes only their own listings | Other customer saw no listing; attempted deletion returned HTTP 404 | PASS |
| Seller deletes own product | Listing and its uploaded image are removed | Authorized deletion returned HTTP 204; database record and image file were removed | PASS |
| Product editing and availability | Editing resubmits for review; unavailable items are hidden | Edit reset status to `pending`; unavailable item disappeared from buyer search | PASS |
| Pending product visibility | Pending product is absent from buyer search/details/inquiries | Search returned zero results; detail and inquiry requests returned HTTP 404 | PASS |
| Admin review queue | Admin can see submitted listing, image, and seller details | Pending listing appeared with the correct seller and image | PASS |
| Product approval | Approved product is available to buyers | Product appeared in buyer search and detail endpoints | PASS |
| Product rejection | Rejected listing is preserved for admin and hidden from buyers | Listing remained in admin results and disappeared from buyer search | PASS |
| Purchase inquiry | Buyer can inquire about an approved product | Inquiry was created and associated with the selected product and users | PASS |
| Seller inquiry access and response | Correct seller receives inquiry and can respond | Seller saw the buyer inquiry; buyer saw the saved response | PASS |
| Inquiry ownership | Another customer cannot update the seller’s inquiry | Update returned HTTP 404 | PASS |
| Password storage and database relationships | Password is hashed and inquiry/product ownership is consistent | bcrypt hash and buyer, seller, product, and response associations verified in MySQL | PASS |
| Admin overview statistics | Counts reflect current database records | Overview counts matched the tested product status | PASS |
| Role-based post-login navigation | Customer goes to homepage; admin goes to admin dashboard | Browser login redirected customer to homepage and admin to `/admin/dashboard` | PASS |
| Buyer/seller dashboard switching | Authenticated customer can switch without signing in again | Same customer session opened both dashboards | PASS |
| Responsive layout | No horizontal overflow at desktop, tablet, or mobile sizes | Homepage and buyer, seller, and admin dashboards had no horizontal overflow | PASS |
| Parameter validation and injection-resistant queries | Invalid filters are rejected and values are parameterized | Existing marketplace/admin unit tests passed, including wildcard handling and bounded filters | PASS |
| Image validation | Spoofed image types/signatures and unsupported formats are rejected | Existing upload validation tests passed | PASS |

## Security review

The read-only security review reported no exploitable vulnerabilities in the reviewed authentication, authorization, CSRF, query, upload, privacy, and marketplace paths. The system tests also confirmed customer role escalation is blocked, admin endpoints are role-protected, seller/inquiry records are owner-scoped, and state-changing requests require CSRF tokens.

## Cleanup and follow-up

All temporary end-to-end and responsive-test accounts and records were removed. The pre-existing administrator account was not modified. No corrective changes were required; repeat these checks after changes to authentication, product moderation, uploads, or inquiry ownership.
