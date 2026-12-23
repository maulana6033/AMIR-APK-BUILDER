// AMIR APK BUILDER - connected to the deployed Cloudflare Worker.
const API_BASE = "https://amir-apk-builder-api.amirmaulana6033.workers.dev";
let mode = "url";
const $ = id => document.getElementById(id);

document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => {
  mode = btn.dataset.tab;
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b === btn));
  $("urlPane").classList.toggle("hidden", mode !== "url");
  $("zipPane").classList.toggle("hidden", mode !== "zip");
}));

$("siteZip")?.addEventListener("change", e => {
  const f = e.target.files[0];
  $("fileName").textContent = f ? `${f.name} · ${(f.size / 1024 / 1024).toFixed(2)} MB` : "Belum ada file dipilih.";
});

function setStatus(message) {
  $("status").textContent = message;
}

$("buildBtn").addEventListener("click", async () => {
  const button = $("buildBtn");
  const appName = $("appName").value.trim();
  const packageName = $("packageName").value.trim();

  if (!appName) return setStatus("Isi nama aplikasi terlebih dahulu.");
  if (!/^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)+$/.test(packageName)) {
    return setStatus("Package name tidak valid. Contoh: com.nama.aplikasi");
  }
  if (!$("terms").checked) return setStatus("Centang pernyataan penggunaan terlebih dahulu.");
  if (mode !== "url") return setStatus("Build dari ZIP belum tersedia. Pilih tab URL Website.");

  let website;
  try {
    website = new URL($("websiteUrl").value.trim());
    if (website.protocol !== "https:" || website.username || website.password) throw new Error();
  } catch {
    return setStatus("Masukkan alamat website HTTPS yang valid.");
  }

  button.disabled = true;
  $("result").classList.add("hidden");
  setStatus("Menghubungkan ke server dan mengirim permintaan build...");

  try {
    const response = await fetch(API_BASE + "/api/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appName, packageName, url: website.href })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Server menolak permintaan (HTTP ${response.status}).`);
    if (!data.jobId) throw new Error("Server tidak memberikan ID build.");
    setStatus("Permintaan diterima. Build sedang dimulai...");
    await poll(data.jobId);
  } catch (error) {
    setStatus("Gagal memulai build: " + (error.message || "Periksa koneksi internet."));
    button.disabled = false;
  }
});

async function poll(jobId) {
  let attempts = 0;
  const maxAttempts = 180;
  while (attempts++ < maxAttempts) {
    try {
      const response = await fetch(API_BASE + "/api/status/" + encodeURIComponent(jobId), { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Gagal membaca status build.");
      if (data.status === "done") {
        const result = $("result");
        result.classList.remove("hidden");
        result.replaceChildren();
        const message = document.createElement("p");
        message.textContent = "APK berhasil dibuat!";
        const link = document.createElement("a");
        link.href = API_BASE + "/api/download?id=" + encodeURIComponent(jobId);
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = "Unduh APK";
        result.append(message, link);
        setStatus("Build selesai. Tekan Unduh APK.");
        $("buildBtn").disabled = false;
        return;
      }
      if (data.status === "failed") throw new Error(data.error || "Build gagal. Periksa log GitHub Actions.");
      setStatus(data.status === "building"
        ? "APK sedang dibuat. Mohon tunggu..."
        : "Permintaan masuk antrean GitHub Actions. Mohon tunggu...");
    } catch (error) {
      setStatus("Pemeriksaan status gagal: " + (error.message || "Koneksi terputus."));
      $("buildBtn").disabled = false;
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  setStatus("Build masih belum selesai. Muat ulang status beberapa saat lagi; jangan kirim build berulang.");
  $("buildBtn").disabled = false;
}