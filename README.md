# AMIR APK BUILDER

Public starter project for building Android WebView APKs from a URL or an HTML/ZIP website.

## Architecture
- `site/`: public frontend.
- `worker/`: Cloudflare Worker API (GitHub Actions dispatch + R2 job storage).
- `android/`: Android WebView wrapper.
- `.github/workflows/build-apk.yml`: Android build workflow.

## Important
This is a starter implementation. It is not ready for public production until you:
1. Create a GitHub repository and add this project.
2. Create a Cloudflare Worker and an R2 bucket.
3. Configure Worker secrets and bindings described below.
4. Set `API_BASE` in `site/app.js` to your deployed Worker URL.
5. Enable GitHub Actions.

Never put GitHub tokens or Worker secrets in frontend files.

## Cloudflare Worker setup
Create an R2 bucket named `amir-apk-builds`. Configure:
- R2 binding: `BUILDS` -> bucket `amir-apk-builds`
- Vars: `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_WORKFLOW` (`build-apk.yml`)
- Secrets: `GITHUB_TOKEN` (fine-grained token with Actions: write + Contents: read)
- Secret: `BUILDER_SHARED_SECRET` (long random secret shared with GitHub Actions)

Deploy `worker/src/index.js` using Wrangler. Example `worker/wrangler.toml` is included.

## GitHub repository secrets
- `BUILDER_API`: deployed Worker base URL, e.g. `https://your-worker.your-subdomain.workers.dev`
- `BUILDER_SHARED_SECRET`: same value as Worker secret

## Frontend
Deploy the contents of `site/` using GitHub Pages or Cloudflare Pages.
Update `API_BASE` in `site/app.js`.

## Build behavior
- URL jobs: wraps the supplied HTTPS URL in a WebView.
- ZIP jobs: ZIP is uploaded to Worker/R2; workflow downloads it, extracts it into Android assets/site, then builds.
- APK is uploaded back to R2 and can be downloaded using the returned job link.
- Only HTTPS URLs are accepted. ZIP uploads are limited by Worker code to 15 MB.
- The generated app requests no dangerous Android permissions by default. Uploaded HTML/JS is user-provided content; only build files you own or trust.
