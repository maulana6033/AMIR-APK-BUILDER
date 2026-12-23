import json, os, urllib.request, pathlib, shutil, zipfile, io, re
root=pathlib.Path(__file__).resolve().parents[1]
meta=json.load(open(root/"job.json"))
api=os.environ["API"]; secret=os.environ["SECRET"]; job=os.environ["JOB"]
def getbin(path):
 req=urllib.request.Request(api+path,headers={"Authorization":"Bearer "+secret})
 with urllib.request.urlopen(req) as r:return r.read()
assets=root/"android/app/src/main/assets/site";assets.mkdir(parents=True,exist_ok=True)
if os.environ["MODE"]=="zip":
 data=getbin("/internal/zip/"+job)
 with zipfile.ZipFile(io.BytesIO(data)) as z:
  names=z.namelist()
  if any(n.startswith("/") or ".." in pathlib.PurePosixPath(n).parts for n in names):raise Exception("Unsafe ZIP paths")
  z.extractall(assets)
 if not (assets/"index.html").exists():
  candidates=list(assets.rglob("index.html"))
  if candidates:
   src=candidates[0].parent
   for p in list(assets.iterdir()):
    if p.is_dir():shutil.rmtree(p)
    else:p.unlink()
   for p in src.iterdir():shutil.move(str(p),assets/p.name)
  else:raise Exception("ZIP must contain index.html")
else:
 (assets/"index.html").write_text('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><script>location.replace('+json.dumps(os.environ["URL"])+')</script></body></html>')
icon=root/"android/app/src/main/res/drawable/app_icon.png"
try:
 data=getbin("/internal/icon/"+job);icon.write_bytes(data)
except Exception:pass
(root/"android/app/src/main/res/values/strings.xml").write_text(f'<resources><string name="app_name">{meta["appName"]}</string><string name="splash_text">{meta.get("splashText","")}</string></resources>')
gradle=root/"android/app/build.gradle"
s=gradle.read_text()
s=re.sub(r'applicationId\\s+"[^"]+"',f'applicationId "{meta["packageName"]}"',s)
gradle.write_text(s)
