const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "Content-Type",
  "access-control-max-age": "86400"
};
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { ...corsHeaders, "content-type": "application/json; charset=utf-8" }
});
const id = () => crypto.randomUUID();
const authorized = (req, env) =>
  Boolean(env.BUILDER_SHARED_SECRET) &&
  req.headers.get("Authorization") === "Bearer " + env.BUILDER_SHARED_SECRET;

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });

    if (!env.BUILDS) return json({ error: "R2 bucket binding BUILDS belum dikonfigurasi." }, 500);

    if (u.pathname === "/api/build" && req.method === "POST") {
      if (!env.GITHUB_OWNER || !env.GITHUB_REPO || !env.GITHUB_TOKEN) {
        return json({ error: "Konfigurasi GitHub Worker belum lengkap." }, 503);
      }
      const form = await req.formData();
      const mode = String(form.get("mode") || "");
      const appName = String(form.get("appName") || "").trim().slice(0, 28);
      const packageName = String(form.get("packageName") || "").trim();
      if (!["url", "zip"].includes(mode) || !appName ||
          !/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(packageName)) {
        return json({ error: "Data build atau package name tidak valid." }, 400);
      }

      const jobId = id();
      const source = {
        mode, appName, packageName,
        accent: String(form.get("accent") || "#18d58b"),
        splashText: String(form.get("splashText") || "Selamat Datang").slice(0, 40)
      };

      if (mode === "url") {
        const rawUrl = String(form.get("url") || "");
        try {
          const parsed = new URL(rawUrl);
          if (parsed.protocol !== "https:") throw new Error("HTTPS required");
          source.url = parsed.href;
        } catch {
          return json({ error: "URL harus HTTPS dan valid." }, 400);
        }
      } else {
        const zip = form.get("siteZip");
        if (!zip || typeof zip.arrayBuffer !== "function" || zip.size < 1 || zip.size > 15 * 1024 * 1024) {
          return json({ error: "File ZIP tidak ditemukan atau melebihi 15 MB." }, 400);
        }
        await env.BUILDS.put("jobs/" + jobId + "/site.zip", await zip.arrayBuffer(), {
          httpMetadata: { contentType: "application/zip" }
        });
      }

      const icon = form.get("icon");
      if (icon && typeof icon.arrayBuffer === "function") {
        if (icon.size > 2 * 1024 * 1024) return json({ error: "Ikon maksimal 2 MB." }, 400);
        await env.BUILDS.put("jobs/" + jobId + "/icon.png", await icon.arrayBuffer());
      }

      await env.BUILDS.put("jobs/" + jobId + "/meta.json", JSON.stringify({
        ...source, status: "queued", created: Date.now()
      }));

      const dispatch = await fetch(
        "https://api.github.com/repos/" + env.GITHUB_OWNER + "/" + env.GITHUB_REPO +
        "/actions/workflows/" + (env.GITHUB_WORKFLOW || "build-apk.yml") + "/dispatches",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.GITHUB_TOKEN,
            Accept: "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "Content-Type": "application/json",
            "User-Agent": "AMIR-APK-BUILDER"
          },
          body: JSON.stringify({
            ref: "main",
            inputs: {
              job_id: jobId, mode,
              app_name: appName,
              package_name: packageName,
              url: source.url || ""
            }
          })
        }
      );

      if (!dispatch.ok) {
        const detail = (await dispatch.text()).slice(0, 300);
        await env.BUILDS.put("jobs/" + jobId + "/meta.json", JSON.stringify({
          ...source, status: "failed", error: "GitHub Actions menolak dispatch: " + detail
        }));
        return json({ error: "GitHub Actions gagal menerima build. Periksa token dan workflow." }, 502);
      }
      return json({ jobId, status: "queued" }, 202);
    }

    const statusMatch = u.pathname.match(/^\/api\/status\/([\w-]+)$/);
    if (statusMatch && req.method === "GET") {
      const raw = await env.BUILDS.get("jobs/" + statusMatch[1] + "/meta.json");
      return raw ? json(JSON.parse(raw)) : json({ error: "Job tidak ditemukan." }, 404);
    }

    const downloadMatch = u.pathname.match(/^\/api\/download\/([\w-]+)$/);
    if (downloadMatch && req.method === "GET") {
      const obj = await env.BUILDS.get("jobs/" + downloadMatch[1] + "/app.apk");
      if (!obj) return json({ error: "APK belum tersedia." }, 404);
      return new Response(obj.body, {
        headers: {
          ...corsHeaders,
          "content-type": "application/vnd.android.package-archive",
          "content-disposition": 'attachment; filename="amir-app-' + downloadMatch[1].slice(0, 8) + '.apk"'
        }
      });
    }

    if (u.pathname === "/internal/job" && req.method === "GET") {
      if (!authorized(req, env)) return json({ error: "Unauthorized" }, 401);
      const jobId = u.searchParams.get("id") || "";
      if (!/^[\w-]{10,64}$/.test(jobId)) return json({ error: "ID job tidak valid." }, 400);
      const raw = await env.BUILDS.get("jobs/" + jobId + "/meta.json");
      if (!raw) return json({ error: "Job tidak ditemukan." }, 404);
      const meta = JSON.parse(raw);
      const zip = await env.BUILDS.get("jobs/" + jobId + "/site.zip");
      const icon = await env.BUILDS.get("jobs/" + jobId + "/icon.png");
      return json({
        ...meta,
        zipAvailable: Boolean(zip),
        iconAvailable: Boolean(icon),
        zipUrl: zip ? u.origin + "/internal/zip/" + jobId : null,
        iconUrl: icon ? u.origin + "/internal/icon/" + jobId : null
      });
    }

    const complete = u.pathname.match(/^\/internal\/complete\/([\w-]+)$/);
    if (complete && req.method === "POST") {
      if (!authorized(req, env)) return json({ error: "Unauthorized" }, 401);
      const key = "jobs/" + complete[1] + "/meta.json";
      const raw = await env.BUILDS.get(key);
      if (!raw) return json({ error: "Job tidak ditemukan." }, 404);
      const apk = await req.arrayBuffer();
      if (apk.byteLength < 1000 || apk.byteLength > 100 * 1024 * 1024) {
        return json({ error: "Ukuran APK tidak valid." }, 413);
      }
      await env.BUILDS.put("jobs/" + complete[1] + "/app.apk", apk, {
        httpMetadata: { contentType: "application/vnd.android.package-archive" }
      });
      const meta = JSON.parse(raw);
      meta.status = "done";
      meta.completed = Date.now();
      await env.BUILDS.put(key, JSON.stringify(meta));
      return json({ ok: true });
    }

    const fail = u.pathname.match(/^\/internal\/fail\/([\w-]+)$/);
    if (fail && req.method === "POST") {
      if (!authorized(req, env)) return json({ error: "Unauthorized" }, 401);
      const key = "jobs/" + fail[1] + "/meta.json";
      const raw = await env.BUILDS.get(key);
      if (raw) {
        const meta = JSON.parse(raw);
        meta.status = "failed";
        meta.error = (await req.text()).slice(0, 500) || "Build gagal di GitHub Actions.";
        await env.BUILDS.put(key, JSON.stringify(meta));
      }
      return json({ ok: true });
    }

    const binary = u.pathname.match(/^\/internal\/(zip|icon)\/([\w-]+)$/);
    if (binary && req.method === "GET") {
      if (!authorized(req, env)) return json({ error: "Unauthorized" }, 401);
      const key = "jobs/" + binary[2] + (binary[1] === "zip" ? "/site.zip" : "/icon.png");
      const obj = await env.BUILDS.get(key);
      return obj ? new Response(obj.body) : json({ error: "File tidak ditemukan." }, 404);
    }

    return json({ service: "AMIR APK BUILDER API", status: "online" });
  }
};
