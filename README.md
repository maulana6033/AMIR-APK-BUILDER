# AMIR APK BUILDER

Pembuat APK Android berbasis WebView dari website HTTPS.

## Struktur
- site/: antarmuka builder.
- worker/: Cloudflare Worker API.
- android/: aplikasi Android WebView.
- .github/workflows/build-apk.yml: workflow build otomatis.

## Arsitektur tanpa R2
- Form mengirim URL website dan identitas aplikasi ke Cloudflare Worker.
- Worker memicu GitHub Actions.
- GitHub Actions membangun APK dan menerbitkannya sebagai aset GitHub Release.
- Worker membaca status workflow; unduhan APK berasal dari GitHub Releases.
- Tidak menggunakan R2, KV, database, atau layanan penyimpanan tambahan.

## Pengaturan Cloudflare Worker
Deploy worker/src/index.js dengan worker/wrangler.toml.
Tambahkan Worker secret:
- GITHUB_TOKEN: fine-grained PAT untuk repo ini dengan izin Actions: Read and write.

Variabel repo dan workflow sudah tersedia di wrangler.toml.
Jangan pernah menaruh token di frontend atau file repository.

## Catatan
- Pembuatan saat ini menggunakan URL HTTPS publik; mode ZIP dan unggah ikon khusus tidak disertakan karena memerlukan penyimpanan file.
- URL sumber harus dapat diakses oleh runner GitHub Actions.
- Setiap APK hasil build disimpan sebagai GitHub Release dengan tag unik apk-<job-id>.
- Build dari push biasa tersedia sebagai Actions artifact selama 7 hari.
- GitHub Actions dan GitHub Releases tetap tunduk pada batas penggunaan dan kebijakan GitHub; penyimpanan tidak tanpa batas.
