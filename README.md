# Sciss' Barber

Sciss' Barber is an appointment and shop-management application for a barbershop. It combines a server-rendered customer website, online multi-service booking, customer and admin accounts, an admin booking calendar, Razorpay and wallet advance payments, and a wallet transaction ledger.

This repository has not been fully exercised end-to-end as part of the accompanying documentation pass. Read [PROJECT_COMPLETION_REPORT.md](PROJECT_COMPLETION_REPORT.md), [PROJECT_STUDY_GUIDE.md](PROJECT_STUDY_GUIDE.md), and [PROJECT_FINAL_CHECKLIST.md](PROJECT_FINAL_CHECKLIST.md) for verified boundaries and remaining work.

## Technology

- Node.js ES modules
- Express 5
- MongoDB and Mongoose
- Pug server-side templates
- Vanilla JavaScript and Tailwind CSS
- JWT authentication in httpOnly cookies, bcrypt password hashing
- Passport Google OAuth
- Nodemailer SMTP
- Razorpay SDK
- Optional Cloudinary profile image uploads

## Requirements

- A Node.js release compatible with the versions in `package.json` (use a currently supported LTS release)
- npm
- MongoDB connection that supports transactions for booking, OTP account creation, wallet and related transactional flows (typically a replica set or managed MongoDB cluster with transaction support)
- SMTP account for OTP and booking notification email
- Google OAuth credentials if Google sign-in is enabled
- Razorpay test/live credentials for the corresponding payment environment
- Cloudinary credentials only if using Cloudinary image hosting

## Install

From the repository root:

```sh
npm ci
```

Copy `.env.example` to `.env`, fill in the required local values, and keep `.env` private and out of version control. `TZ=Asia/Calcutta` aligns server-local booking dates with the application's IST calendar boundaries.

```sh
cp .env.example .env
```

### Environment variables

| Variable | Required for | Notes |
|---|---|---|
| `MONGO_URI` | Application startup | MongoDB connection string. Use a transaction-capable development database. |
| `PORT` | HTTP listener | Port passed to Express `listen`. |
| `TZ` | Date and time handling | Set to `Asia/Calcutta` so local date parsing uses IST. |
| `JWT_SECRET` | Customer/admin authentication | Keep private and use a long random value. |
| `EMAIL_USER` | OTP and notification email | SMTP sender account. |
| `EMAIL_PASS` | OTP and notification email | SMTP credential/app password. |
| `GOOGLE_CLIENT_ID` | Google OAuth | OAuth client identifier. |
| `GOOGLE_CLIENT_SECRET` | Google OAuth | OAuth client secret. |
| `GOOGLE_CALLBACK_URL` | Google OAuth | Must match the callback configured with Google. |
| `RAZORPAY_KEY_ID` | Razorpay checkout/orders | Use test credentials outside production. The key ID is sent to the checkout client. |
| `RAZORPAY_KEY_SECRET` | Razorpay server verification | Keep private; used to verify signatures. |
| `NODE_ENV` | Runtime behavior | `production` enables secure cookies and production error-message handling. |
| `CLOUDINARY_CLOUD_NAME` | Optional image hosting | If all Cloudinary values are unset, uploads use the local fallback. |
| `CLOUDINARY_API_KEY` | Optional image hosting | Secret-related provider configuration. |
| `CLOUDINARY_API_SECRET` | Optional image hosting | Keep private. |
| `SHOP_ADMIN_EMAIL` | Optional booking email recipient | If unset, booking notification code uses the first admin account email. |

Never paste actual `.env` values into issues, screenshots, docs or source control. The checked-in example contains placeholders only; use this table to understand what each setting is used for.

## Database and seed data

`server.js` connects to MongoDB before accepting requests. The application uses MongoDB transactions in booking creation, email-verification account creation, wallet payment/refund and some admin booking actions. A standalone MongoDB server may not support these operations; use a local replica set or suitable managed cluster.

Seed helpers are in `scripts/seedCategories.js`, `scripts/seedBarbers.js`, and `scripts/seedShopRules.js`. `utils/seedAdmin.js` provides an admin setup helper. Inspect each helper and verify the selected database URI before running it. Do not run seed scripts against production accidentally. This documentation task did not change database data.

## Run

Development server with Nodemon:

```sh
npm run dev
```

Production-style entry point:

```sh
npm start
```

The server attempts an SMTP verification during startup. SMTP verification failure is logged but does not prevent the listener from starting; email OTP functionality will still require working SMTP configuration.

To rebuild/watch Tailwind output while developing styles:

```sh
npm run dev:css
```

The app serves generated styles from `public/css/output.css`; source styles are in `public/css/input.css`.

## Main workflows

### Customer

- Browse home, about and service catalog.
- Register through email OTP or Google OAuth; normal password signup creates the account only after successful email verification.
- Sign in, update profile/email/password/photo and view wallet.
- Choose multiple services, check combined-duration slots and create a booking.
- Pay the advance using Razorpay or wallet.
- View booking history/details and a booking receipt; eligible cancellation can credit a successful advance to wallet.

### Admin

- Sign in separately and access dashboard, customer list, service management, bookings and calendar.
- View booking details, create walk-in records, update eligible statuses, cancel or reschedule appointments.
- The Revenue, Payments, Referrals, and Calendar pages use protected admin APIs. The calendar supports full-day and time-range shop closures; a referred customer's first completed booking credits ₹50 to the referrer's wallet.

## Folder map

```text
config/        MongoDB, Passport and Razorpay configuration
controllers/   HTTP handlers and page rendering
middlewares/   Auth, validation, uploads and error handling
models/        Mongoose schemas and relationships
routes/        Customer, admin, booking, payment, wallet and service routes
services/      Business workflows and provider integration
utils/         Errors, password helpers, seed/admin and cookie helpers
views/         Pug customer, admin, layout and error templates
public/        Tailwind CSS and image assets
scripts/       Shop data seed helpers
tests/         Automated test source files (not run during this documentation pass)
```

## Architecture at a glance

`server.js` starts the app after connecting MongoDB. `app.js` sets up Express and mounts route modules. Routes apply middleware and call controllers. Controllers handle HTTP inputs and responses; services coordinate business rules, Mongoose models and external providers; models define persisted data. Pug renders pages on the server, and template JavaScript uses `fetch` for API-driven interactions. See [PROJECT_STUDY_GUIDE.md](PROJECT_STUDY_GUIDE.md) for source-by-source flow explanations.

## Security and operational notes

- `.env` is listed in `.gitignore`; do not commit credentials. Rotate a secret if it is ever exposed.
- Customer and admin authentication use distinct httpOnly cookies. Set `NODE_ENV=production` behind HTTPS to enable secure cookies.
- Keep Razorpay secret, SMTP password, Google OAuth secret, Cloudinary secret and JWT secret server-side.
- Keep the app on a transaction-capable MongoDB deployment. Payment and wallet correctness depends on database transaction behavior.
- Use Razorpay test mode for development. Do not use real customer payment credentials during review.
- Uploaded profile images may use local disk when Cloudinary is not configured; confirm persistence and cleanup behavior for the deployment platform.
- Error responses intentionally avoid exposing internal error details in production for APIs.

## Documentation

- [Project completion report](PROJECT_COMPLETION_REPORT.md) — features, routes, models and evidence-based statuses.
- [Project study guide](PROJECT_STUDY_GUIDE.md) — how to trace workflows through actual source files.
- [Project memory](PROJECT_MEMORY.md) — ongoing handover notes and historical context.
