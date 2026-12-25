# SERVER GLOBAL CHAT

Independent project folder; existing AMIR APK BUILDER files are untouched.

## Stack
- Frontend: static HTML/CSS/JS
- API: Cloudflare Workers
- Database: Cloudflare D1
- Media/background files: Cloudflare R2
- Realtime/presence: Cloudflare Durable Objects (next deployment step)

## Current status
This commit adds the product specification, database schema, and deployment configuration. It is **not yet a live chat service**. It becomes globally usable after a Cloudflare Worker, D1 database, R2 bucket, and secrets are configured and deployed.

## Rooms and moderation rules
- GLOBAL: profanity filtered
- ALL SERVER: combines SERVER 1–5, profanity filtered
- SERVER 1, 2, 3: profanity filtered
- SERVER 4, 5: profanity allowed in their own rooms
- Profane SERVER 4/5 messages are excluded from ALL SERVER but remain in their original room.

## Storage policy
- Keep message text and metadata in D1.
- Put JPG/JPEG backgrounds, images, GIFs, and audio in R2.
- Apply upload size/type limits and rate limits.
- Expire temporary uploads and old presence records.
- Never store passwords in plaintext; use a salted password hash.
- Do not delete chat history automatically without an explicit retention policy.

## Database
Import `schema.sql` into a new D1 database before deploying the API.

## Required Cloudflare configuration
Create a D1 database and R2 bucket, then configure the bindings in `wrangler.toml`.
Set `AUTH_SECRET` as a Worker secret (a long random value). Set `ADMIN_PHONES` as a Worker secret containing a JSON array of admin phone numbers, e.g. `["+6281234567890"]`. Do not put secrets in frontend files or commit them.

## Important
Phone + password without OTP does not verify that the user owns that phone number. Admin authorization must be enforced by the Worker, never by a hidden button in the browser.
