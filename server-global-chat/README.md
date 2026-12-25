# SERVER GLOBAL CHAT

Independent project folder; existing AMIR APK BUILDER files are untouched.

## Stack
- Frontend: static HTML/CSS/JS
- API: Cloudflare Workers
- Database: Cloudflare D1
- Realtime/presence: current API uses D1 heartbeat; Durable Objects/WebSocket are a later upgrade.
- **No Cloudflare R2 is used or required.**

## Storage and media limits
- Text messages, account records, reactions, announcements, moderation records, and settings metadata are stored in D1.
- File uploads are disabled: no image, GIF, audio, sticker, or JPG background upload endpoint is available.
- No R2 bucket or R2 binding is needed.
- Do not store passwords in plaintext; passwords use salted PBKDF2 hashes.
- Do not delete chat history automatically without an explicit retention policy.

## Rooms and moderation rules
- GLOBAL: profanity filtered
- ALL SERVER: combines eligible messages from SERVER 1–5, profanity filtered
- SERVER 1, 2, 3: profanity filtered
- SERVER 4, 5: profanity allowed in their own rooms
- Profane SERVER 4/5 messages are excluded from ALL SERVER but remain in their original room.

## Database
Import `schema.sql` into a new D1 database before deploying the API.

## Required Cloudflare configuration
Create a D1 database and configure its binding in `wrangler.toml`.
Set `AUTH_SECRET` as a Worker secret (a long random value). Set `ADMIN_PHONES` as a Worker secret containing a JSON array of admin phone numbers, e.g. `["+6281234567890"]`. Do not put secrets in frontend files or commit them.

## Important
Phone + password without OTP does not verify that the user owns that phone number. Admin authorization must be enforced by the Worker, never by a hidden button in the browser. ## Deployment progress (25 Dec 2026)
- D1 database `server-global-chat` created in APAC and schema applied (8 application tables verified).
- Worker `server-global-chat-api` uploaded with D1 binding and workers.dev subdomain enabled.
- `AUTH_SECRET` configured as a Worker secret; secret value is not stored in this repository.
- Frontend API default points to `https://server-global-chat-api.amirmaulana603.workers.dev`.
- R2 is not configured or used.
- End-to-end browser/API verification and admin setup are still pending; do not treat the service as fully launched yet.
