# FileDrop — Unlimited File Sharing (Next.js)

Full-featured file-sharing SaaS: unlimited uploads, unlimited storage, files never expire, share links, password protection, pricing plans, payments (manual UPI + Razorpay), email verification and a complete Admin Panel with **manual site settings**.

## Features

**Users**
- Register / Login (JWT httpOnly cookie, bcrypt passwords)
- Unlimited file uploads (drag & drop or browse, multi-file, upload progress)
- Unlimited storage, files stored **forever** (no expiry)
- Share links (`?file=<token>`), public/private toggle per file
- **Password-protected share links** (unlock screen + short-lived unlock token)
- Rename, delete, download counter, search & sort dashboard
- **One link for many files**: select files → *Create one link*; recipients get one page with every file
- **Folder upload** (button or drag & drop): the whole folder gets one link, sub-folders are kept
- **Download all as ZIP** with one click (folder structure kept); owners can also ZIP their selected files
- **Preview** images, video, audio and PDF without downloading (dashboard and share pages)
- **Chunked, resumable uploads for big files** (≥ 8 MB, any size — GBs work): sent in 8 MB pieces,
  network drops are retried automatically, and if the tab closes or the connection stays down,
  selecting the same file again continues from where it stopped (unfinished uploads are kept 3 days)
- **Resumable downloads & video seeking** (HTTP Range support)
- **Link expiry** (optional): 1 / 7 / 30 days or a custom date — the file stays in the account
- Bulk delete, rename links, cancel a running upload, change password
- Upgrade plans: Manual UPI flow (submit txn ref → admin approves) or Razorpay auto-checkout

**Admin Panel** (`/` → Admin button, admin-only)
- Overview: platform stats, 7-day upload chart, recent users/files
- Users: promote/demote admin, assign plans, **manual email verification**, delete
- Files: view/delete all platform files
- Payments: approve/reject manual orders, see Razorpay payments
- Plans: full CRUD (price, currency, period, features, badge, visibility, order)
- **Settings (manual site control)**:
  - Site identity: name, support email, tagline, announcement banner
  - Registration & uploads: allow/disable registration, require email verification, max upload size per file (MB)
  - Payments: mode (manual/Razorpay), Razorpay key + secret, payment instructions
  - Email (SMTP): host, port, user, password, from — for automatic verification emails

Every settings change applies **live** across the site (no restart).

## Tech stack
- Next.js 16 (App Router) + TypeScript
- Tailwind CSS 4 + shadcn/ui (emerald theme)
- Prisma ORM + SQLite
- Razorpay Checkout JS + nodemailer (optional SMTP)

## Setup

```bash
# 1. install
npm install

# 2. configure env — just copy .env.example to .env, nothing to edit:
#    (it already uses a relative DB path that works on any machine/server)
cp .env.example .env          # Windows: copy .env.example .env

# 3. create database schema (creates db/custom.db)
npm run db:push

# 4. run (http://localhost:3000)
npm run dev

# production
npm run build
npm start
```

The scripts are cross-platform (Windows cmd/PowerShell, macOS, Linux) and do not need Bun.

**Where data lives:** the database is `db/custom.db` and uploaded files are in `uploads/`, both in the
project folder, in dev and in production. `npm start` (`scripts/start.mjs`) makes sure the production
server uses these folders, because the standalone server otherwise runs inside `.next/standalone`,
which every build wipes. The build never copies `uploads/` or `db/`. To keep files somewhere else,
set `UPLOAD_DIR` (for example `UPLOAD_DIR=/data/filedrop-uploads`). Use `PORT` to change the port.
Back up both folders.

**Login secret:** logins are signed with `JWT_SECRET`. Leave it out of `.env` and a random secret is
generated on first start and kept in `db/.jwt-secret`. Keep that file private: anyone who has it can
sign in as any user. Deleting it (or changing `JWT_SECRET`) logs everyone out. The secret that older
versions of `.env.example` shipped with is public, so it is ignored.

Admin + plans are seeded automatically on first request (the admin only while no admin exists).

**Admin login (local development):** `admin@filedrop.in` / `Admin@12345`. Change the password after
the first login (Dashboard → your name (top right) → *Change password*). On a server, set
`ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` instead. Without them, a production server makes a random
admin password and prints it once in its log; the demo password is never used there.

**Deploying to a server:** see [DEPLOY.md](DEPLOY.md). One script sets up a Linux VPS with your
domain, HTTPS, Nginx and backups. `APP_URL` (for example `https://files.example.com`) sets the address
used in emails.

> **Windows note:** after changing `prisma/schema.prisma`, stop `npm run dev` first, then run
> `npm run db:push`. A running server locks Prisma's engine file (`EPERM ... query_engine-windows.dll.node`).

## Upload API

The app picks the route by itself. For scripts:

- **Small files (< 8 MB):** `POST /api/files` (multipart, field `files`). One request may be at most
  100 MB; bigger requests get `413`, because this route reads the whole request into memory.
- **Big files (chunked, resumable):**
  1. `POST /api/uploads` with `{ "name", "size", "mimeType", "path" }` returns `{ id, chunkSize }`.
  2. `PUT /api/uploads/:id?offset=N` sends the raw bytes of one chunk (max 8 MB) starting at byte `N`.
     If `N` is not where the server is, the answer is `409 { received }`; continue from `received`.
  3. `GET /api/uploads/:id` returns `{ received, size }`, so you know where to resume.
  4. `POST /api/uploads/:id/complete` turns it into a normal file once all bytes are in.
  5. `DELETE /api/uploads/:id` cancels it.

  Unfinished pieces live in `uploads/.parts/` and are removed after 3 days without activity.

## Razorpay (optional)
Admin → Settings → Payments → set mode to **Razorpay**, paste your `key id` and `key secret`. Plans then open the Razorpay checkout automatically; without keys the app falls back to the manual UPI flow.

## Email verification (optional)
Admin → Settings → toggle **Require email verification**. With SMTP configured, users get an automatic email link. Without SMTP, verification links appear in Admin → Users for manual sharing.

## Project structure
```
src/
  app/
    api/
      auth/{register,login,logout,me,verify}
      files/, files/[id], files/[id]/download, files/zip, files/delete
      uploads/, uploads/[id], uploads/[id]/complete   (chunked uploads)
      collections/, collections/[id], c/[token]{,/unlock,/zip,/files/[fileId]}
      share/[token]{,/download,/unlock}
      plans/
      payments/{,/confirm,/verify}
      settings/
      admin/{stats,users,users/[id],files,files/[id],plans,plans/[id],payments,payments/[id],settings}
    page.tsx, layout.tsx
  components/app/
    landing, auth-dialog, dashboard, shared-file,
    purchase-dialog, admin-panel, file-icon, types
  lib/  auth, db, storage, chunked, zip, serve, collections, preview, settings, seed, mail, razorpay, utils
prisma/schema.prisma   (User, File, Collection, CollectionItem, Plan, PaymentOrder, Setting)
```
