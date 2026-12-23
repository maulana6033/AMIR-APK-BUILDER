// Set this to your deployed Cloudflare Worker URL.
const API_BASE = "https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev";
let mode = "url", iconData = null;
const $ = id => document.getElementById(id);
document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => {
  mode = btn.dataset.tab;
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b === btn));
  $("urlPane").classList.toggle("hidden", mode !== "url");
  $("zipPane").classList.toggle("hidden", mode !== "zip");
}));
$("siteZip").addEventListener("change", e => {
  const f=e.target.files[0]; $("fileName").textContent=f?`${f.name} · ${(f.size/1024/1024).toFixed(2)} MB`:"Belum ada file dipilih.";
});
$("appIcon").addEventListener("change", e => {
  const f=e.target.files[0]; if(!f)return;
  if(!["image/png","image/jpeg"].includes(f.type)){alert("Gunakan PNG atau JPG.");return;}
  const reader=new FileReader();reader.onload=()=>{iconData=reader.result;$("iconPreview").innerHTML=`<img src="${iconData}" alt="Preview ikon">`;};reader.readAsDataURL(f);
});
function setStatus(msg){$("status").textContent=msg;}
$("buildBtn").addEventListener("click", async () => {
  const name=$("appName").value.trim(), pkg=$("packageName").value.trim();
  if(!name){setStatus("Isi nama aplikasi terlebih dahulu.");return;}
  if(!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(pkg)){setStatus("Package name tidak valid. Contoh: com.nama.aplikasi");return;}
  if(!$("terms").checked){setStatus("Centang pernyataan penggunaan terlebih dahulu.");return;}
  if(mode==="url"){
    let u;try{u=new URL($("websiteUrl").value.trim());}catch{setStatus("Alamat website tidak valid.");return;}
    if(u.protocol!=="https:"){setStatus("Gunakan alamat HTTPS.");return;}
  } else {
    const f=$("siteZip").files[0];if(!f){setStatus("Pilih file ZIP terlebih dahulu.");return;}
    if(f.size>15*1024*1024){setStatus("Ukuran ZIP maksimal 15 MB.");return;}
    if(!f.name.toLowerCase().endsWith(".zip")){setStatus("File harus berformat ZIP.");return;}
  }
  if(API_BASE.includes("YOUR-WORKER")){setStatus("Backend belum dipasang. Deploy Cloudflare Worker lalu isi API_BASE di site/app.js.");return;}
  const fd=new FormData();
  fd.append("mode",mode);fd.append("appName",name);fd.append("packageName",pkg);
  fd.append("accent",$("accent").value);fd.append("splashText",$("splashText").value);
  if(iconData)fd.append("icon",await (await fetch(iconData)).blob(),"icon.png");
  if(mode==="url")fd.append("url",$("websiteUrl").value.trim());else fd.append("siteZip",$("siteZip").files[0]);
  $("buildBtn").disabled=true;$("result").classList.add("hidden");setStatus("Mengirim permintaan build...");
  try{
    const r=await fetch(API_BASE+"/api/build",{method:"POST",body:fd});
    const data=await r.json();if(!r.ok)throw new Error(data.error||"Build request gagal.");
    setStatus("Permintaan diterima. ID pekerjaan: "+data.jobId);
    poll(data.jobId);
  }catch(e){setStatus(e.message);$("buildBtn").disabled=false;}
});
async function poll(id){
  try{
    const r=await fetch(API_BASE+"/api/status/"+encodeURIComponent(id));const d=await r.json();
    if(d.status==="done"){
      $("result").classList.remove("hidden");$("result").innerHTML=`<p><b>APK siap!</b></p><p><a href="${API_BASE}/api/download/${encodeURIComponent(id)}">Unduh APK</a></p>`;
      setStatus("Build selesai.");$("buildBtn").disabled=false;return;
    }
    if(d.status==="failed"){setStatus("Build gagal: "+(d.error||"Periksa konfigurasi build."));$("buildBtn").disabled=false;return;}
    setStatus("Status build: "+d.status+"…");setTimeout(()=>poll(id),8000);
  }catch(e){setStatus("Belum dapat membaca status. Coba periksa lagi nanti.");$("buildBtn").disabled=false;}
}