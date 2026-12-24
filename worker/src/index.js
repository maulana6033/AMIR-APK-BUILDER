const corsHeaders = {"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"Content-Type"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...corsHeaders,"content-type":"application/json; charset=utf-8"}});
const headers=env=>({Authorization:"Bearer "+env.GITHUB_TOKEN,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"AMIR-APK-BUILDER"});
export default {async fetch(req,env){
 const u=new URL(req.url);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
 if(u.pathname==="/api/build"&&req.method==="POST"){
  if(!env.GITHUB_TOKEN||!env.GITHUB_OWNER||!env.GITHUB_REPO)return json({error:"Konfigurasi GitHub Worker belum lengkap."},503);
  let d;try{d=await req.json()}catch{return json({error:"Format permintaan tidak valid."},400)}
  const appName=String(d.appName||"").trim().slice(0,28),pkg=String(d.packageName||"").trim();
  const iconBase64=String(d.iconBase64||"").trim();
  if(iconBase64.length>55000|| (iconBase64 && !/^[A-Za-z0-9+/]+={0,2}$/.test(iconBase64)))return json({error:"Data ikon tidak valid atau terlalu besar. Pilih ulang ikon."},400);
  let site;try{site=new URL(String(d.url||""));if(site.protocol!=="https:"||site.username||site.password)throw Error()}catch{return json({error:"URL harus HTTPS dan valid."},400)}
  if(!appName||!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(pkg))return json({error:"Nama aplikasi atau package name tidak valid."},400);
  const jobId=crypto.randomUUID(),workflow=env.GITHUB_WORKFLOW||"build-apk.yml";
  const r=await fetch("https://api.github.com/repos/"+env.GITHUB_OWNER+"/"+env.GITHUB_REPO+"/actions/workflows/"+encodeURIComponent(workflow)+"/dispatches",{method:"POST",headers:{...headers(env),"Content-Type":"application/json"},body:JSON.stringify({ref:"main",inputs:{job_id:jobId,app_name:appName,package_name:pkg,url:site.href,icon_base64:iconBase64}})});
  if(!r.ok)return json({error:"GitHub Actions gagal menerima build. Periksa izin token dan workflow."},502);
  return json({jobId,status:"queued"},202);
 }
 const m=u.pathname.match(/^\/api\/status\/([0-9a-f-]{36})$/i);
 if(m&&req.method==="GET"){
  const r=await fetch("https://api.github.com/repos/"+env.GITHUB_OWNER+"/"+env.GITHUB_REPO+"/actions/workflows/"+encodeURIComponent(env.GITHUB_WORKFLOW||"build-apk.yml")+"/runs?event=workflow_dispatch&per_page=100",{headers:headers(env)});
  if(!r.ok)return json({error:"Tidak dapat membaca status GitHub Actions."},502);
  const d=await r.json(),run=(d.workflow_runs||[]).find(x=>x.display_title==="AMIR APK BUILD "+m[1]);
  if(!run)return json({jobId:m[1],status:"queued"});
  if(run.status!=="completed")return json({jobId:m[1],status:run.status==="in_progress"?"building":"queued"});
  if(run.conclusion!=="success")return json({jobId:m[1],status:"failed",error:"Build gagal. Periksa log GitHub Actions."});
  return json({jobId:m[1],status:"done",downloadUrl:"https://github.com/"+env.GITHUB_OWNER+"/"+env.GITHUB_REPO+"/releases/download/apk-"+m[1]+"/app-debug.apk"});
 }
 if(u.pathname==="/api/download"&&req.method==="GET"){
  const id=u.searchParams.get("id")||"";
  if(!/^[0-9a-f-]{36}$/i.test(id))return json({error:"ID build tidak valid."},400);
  return Response.redirect("https://github.com/"+env.GITHUB_OWNER+"/"+env.GITHUB_REPO+"/releases/download/apk-"+id+"/app-debug.apk",302);
 }
 return json({service:"AMIR APK BUILDER API",status:"online",storage:"GitHub Releases"});
}};