const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"Content-Type"}}); 
const cors=()=>new Response(null,{status:204,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"Content-Type"}});
const id=()=>crypto.randomUUID();
export default {
 async fetch(req,env){
  const u=new URL(req.url); if(req.method==="OPTIONS")return cors();
  if(u.pathname==="/api/build"&&req.method==="POST"){
   const ip=req.headers.get("CF-Connecting-IP")||"unknown";
   const key="rate:"+ip, prior=await env.BUILDS.get(key);
   if(prior&&Number(prior)>Date.now()-60*60*1000)return json({error:"Batas sementara: satu build per jam per alamat jaringan."},429);
   const form=await req.formData();const mode=form.get("mode"),appName=String(form.get("appName")||"").slice(0,28),pkg=String(form.get("packageName")||"");
   if(!["url","zip"].includes(mode)||!appName||!/^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)+$/.test(pkg))return json({error:"Data build tidak valid."},400);
   const jobId=id();let source={mode,appName,packageName:pkg,accent:String(form.get("accent")||"#18d58b"),splashText:String(form.get("splashText")||"").slice(0,40)};
   if(mode==="url"){const url=String(form.get("url")||"");try{const x=new URL(url);if(x.protocol!=="https:")throw 0;source.url=url;}catch{return json({error:"URL harus HTTPS dan valid."},400);}}
   else {const f=form.get("siteZip");if(!f||typeof f.arrayBuffer!=="function"||f.size>15*1024*1024)return json({error:"ZIP tidak ditemukan atau melebihi 15 MB."},400);await env.BUILDS.put("jobs/"+jobId+"/site.zip",await f.arrayBuffer(),{httpMetadata:{contentType:"application/zip"}});}
   const icon=form.get("icon");if(icon&&typeof icon.arrayBuffer==="function"&&icon.size<=2*1024*1024)await env.BUILDS.put("jobs/"+jobId+"/icon.png",await icon.arrayBuffer());
   await env.BUILDS.put("jobs/"+jobId+"/meta.json",JSON.stringify({...source,status:"queued",created:Date.now()}));
   const dispatch=await fetch(`https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/actions/workflows/${env.GITHUB_WORKFLOW||"build-apk.yml"}/dispatches`,{method:"POST",headers:{Authorization:`Bearer ${env.GITHUB_TOKEN}`,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json","User-Agent":"AMIR-APK-BUILDER"},body:JSON.stringify({ref:"main",inputs:{job_id:jobId,mode,app_name:appName,package_name:pkg,url:source.url||""}})});
   if(!dispatch.ok){await env.BUILDS.put("jobs/"+jobId+"/meta.json",JSON.stringify({...source,status:"failed",error:"GitHub Actions dispatch gagal."}));return json({error:"Server build belum siap. Periksa konfigurasi GitHub."},502);}
   await env.BUILDS.put(key,String(Date.now()),{expirationTtl:3600});return json({jobId,status:"queued"},202);
  }
  const statusMatch=u.pathname.match(/^\\/api\\/status\\/([\\w-]+)$/);
  if(statusMatch){const m=await env.BUILDS.get("jobs/"+statusMatch[1]+"/meta.json");return m?json(JSON.parse(m)):json({error:"Job tidak ditemukan."},404);}
  const dl=u.pathname.match(/^\\/api\\/download\\/([\\w-]+)$/);
  if(dl){const obj=await env.BUILDS.get("jobs/"+dl[1]+"/app.apk");if(!obj)return json({error:"APK belum tersedia."},404);return new Response(obj.body,{headers:{"content-type":"application/vnd.android.package-archive","content-disposition":`attachment; filename="amir-app-${dl[1].slice(0,8)}.apk"`,"access-control-allow-origin":"*"}});}
  if(u.pathname==="/internal/job"&&req.method==="GET"){if(req.headers.get("Authorization")!=="Bearer "+env.BUILDER_SHARED_SECRET)return json({error:"Unauthorized"},401);const job=u.searchParams.get("id");const meta=await env.BUILDS.get("jobs/"+job+"/meta.json");if(!meta)return json({error:"Not found"},404);const m=JSON.parse(meta);const zip=await env.BUILDS.get("jobs/"+job+"/site.zip");const icon=await env.BUILDS.get("jobs/"+job+"/icon.png");return json({...m,zipAvailable:!!zip,iconAvailable:!!icon,zipUrl:zip?`${u.origin}/internal/zip/${job}`:null,iconUrl:icon?`${u.origin}/internal/icon/${job}`:null});}
  const upload=u.pathname.match(/^\\/internal\\/complete\\/([\\w-]+)$/);
  if(upload&&req.method==="POST"){if(req.headers.get("Authorization")!=="Bearer "+env.BUILDER_SHARED_SECRET)return json({error:"Unauthorized"},401);const apk=await req.arrayBuffer();if(apk.byteLength>100*1024*1024)return json({error:"APK too large"},413);await env.BUILDS.put("jobs/"+upload[1]+"/app.apk",apk,{httpMetadata:{contentType:"application/vnd.android.package-archive"}});const key="jobs/"+upload[1]+"/meta.json",m=JSON.parse(await env.BUILDS.get(key));m.status="done";await env.BUILDS.put(key,JSON.stringify(m));return json({ok:true});}
  const fail=u.pathname.match(/^\\/internal\\/fail\\/([\\w-]+)$/);
  if(fail&&req.method==="POST"){if(req.headers.get("Authorization")!=="Bearer "+env.BUILDER_SHARED_SECRET)return json({error:"Unauthorized"},401);const key="jobs/"+fail[1]+"/meta.json",raw=await env.BUILDS.get(key);if(raw){const m=JSON.parse(raw);m.status="failed";m.error=(await req.text()).slice(0,500);await env.BUILDS.put(key,JSON.stringify(m));}return json({ok:true});}
  const binary=u.pathname.match(/^\\/internal\\/(zip|icon)\\/([\\w-]+)$/);
  if(binary){if(req.headers.get("Authorization")!=="Bearer "+env.BUILDER_SHARED_SECRET)return json({error:"Unauthorized"},401);const obj=await env.BUILDS.get(`jobs/${binary[2]}/${binary[1]==="zip"?"site.zip":"icon.png"}`);return obj?new Response(obj.body):json({error:"Not found"},404);}
  return json({service:"AMIR APK BUILDER API",status:"online"});
 }
};