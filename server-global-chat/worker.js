const ROOMS = ["GLOBAL", "SERVER 1", "SERVER 2", "SERVER 3", "SERVER 4", "SERVER 5"];
const FILTERED_ROOMS = new Set(["GLOBAL", "SERVER 1", "SERVER 2", "SERVER 3"]);
const BAD_WORDS = ["anjing","bangsat","bajingan","goblok","tolol","kontol","memek","fuck","shit","bitch","asshole"];
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const now = () => Math.floor(Date.now() / 1000);
const uid = () => crypto.randomUUID();
const enc = new TextEncoder();
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function derive(password, salt) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({name:"PBKDF2", salt:enc.encode(salt), iterations:210000, hash:"SHA-256"}, key, 256));
}
async function sign(payload, secret) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), {name:"HMAC", hash:"SHA-256"}, false, ["sign"]);
  const body = b64(enc.encode(JSON.stringify(payload)));
  const sig = b64(await crypto.subtle.sign("HMAC", key, enc.encode(body)));
  return body + "." + sig;
}
async function verify(token, secret) {
  try {
    const [body, sig] = token.split(".");
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), {name:"HMAC", hash:"SHA-256"}, false, ["verify"]);
    const raw = Uint8Array.from(atob(sig.replace(/-/g,"+").replace(/_/g,"/")), c => c.charCodeAt(0));
    const ok = await crypto.subtle.verify("HMAC", key, raw, enc.encode(body));
    const p = JSON.parse(atob(body.replace(/-/g,"+").replace(/_/g,"/")));
    return ok && p.exp > now() ? p : null;
  } catch { return null; }
}
function cors(req, response) {
  const origin = req.headers.get("Origin") || "*";
  const h = new Headers(response.headers);
  h.set("access-control-allow-origin", origin);
  h.set("vary", "Origin");
  h.set("access-control-allow-methods", "GET,POST,PUT,DELETE,OPTIONS");
  h.set("access-control-allow-headers", "content-type,authorization");
  return new Response(response.body, {status:response.status, headers:h});
}
function cleanText(s, max) { return String(s ?? "").trim().slice(0, max); }
function hasProfanity(s) {
  const t = s.toLowerCase();
  return BAD_WORDS.some(w => w && t.includes(w));
}
async function auth(req, env) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i,"");
  return token ? verify(token, env.AUTH_SECRET) : null;
}
async function userRow(env, id) {
  return env.DB.prepare("SELECT id,phone,role,blocked,block_reason FROM users WHERE id=?").bind(id).first();
}
async function requireUser(req, env) {
  const p = await auth(req, env);
  if (!p) return {error:json({error:"Silakan login kembali."},401)};
  const user = await userRow(env,p.sub);
  if (!user) return {error:json({error:"Akun tidak ditemukan."},401)};
  return {user};
}
function isAdmin(user, env) {
  let phones = [];
  try { phones = JSON.parse(env.ADMIN_PHONES || "[]"); } catch {}
  return user.role === "admin" && phones.includes(user.phone);
}
async function route(req, env) {
  const url = new URL(req.url), path = url.pathname;
  if (req.method === "OPTIONS") return new Response(null,{status:204});
  if (path === "/api/health") return json({ok:true,service:"SERVER GLOBAL CHAT API",time:now()});

  if (path === "/api/register" && req.method === "POST") {
    const b = await req.json();
    const phone = cleanText(b.phone,20), password = String(b.password || "");
    if (!/^\+?[0-9]{8,18}$/.test(phone) || password.length < 8 || password.length > 128)
      return json({error:"Nomor telepon atau kata sandi tidak valid. Kata sandi minimal 8 karakter."},400);
    const salt = uid(), hash = await derive(password,salt), id = uid(), ts = now();
    try {
      await env.DB.prepare("INSERT INTO users(id,phone,password_hash,password_salt,created_at,last_active) VALUES(?,?,?,?,?,?)")
        .bind(id,phone,hash,salt,ts,ts).run();
    } catch { return json({error:"Nomor telepon sudah terdaftar."},409); }
    const token = await sign({sub:id,exp:ts+604800},env.AUTH_SECRET);
    return json({token,user:{id,anonymous:true,blocked:false}});
  }

  if (path === "/api/login" && req.method === "POST") {
    const b = await req.json(), phone = cleanText(b.phone,20), password = String(b.password || "");
    const u = await env.DB.prepare("SELECT * FROM users WHERE phone=?").bind(phone).first();
    if (!u || await derive(password,u.password_salt) !== u.password_hash)
      return json({error:"Nomor telepon atau kata sandi salah."},401);
    const ts = now();
    await env.DB.prepare("UPDATE users SET last_active=? WHERE id=?").bind(ts,u.id).run();
    const token = await sign({sub:u.id,exp:ts+604800},env.AUTH_SECRET);
    return json({token,user:{id:u.id,anonymous:true,blocked:!!u.blocked,blockReason:u.block_reason}});
  }

  const session = await requireUser(req,env);
  if (session.error) return session.error;
  const user = session.user;

  if (path === "/api/me" && req.method === "GET")
    return json({user:{id:user.id,anonymous:true,blocked:!!user.blocked,blockReason:user.block_reason}});

  if (path === "/api/messages" && req.method === "GET") {
    const room = url.searchParams.get("room") || "GLOBAL";
    if (!ROOMS.includes(room) && room !== "ALL SERVER") return json({error:"Room tidak dikenal."},400);
    let rows;
    if (room === "ALL SERVER") {
      rows = await env.DB.prepare("SELECT m.id,m.room,m.kind,m.body,m.media_key,m.reply_to,m.edited_at,m.created_at FROM messages m WHERE m.deleted_at IS NULL AND (m.room IN ('SERVER 1','SERVER 2','SERVER 3') OR (m.room IN ('SERVER 4','SERVER 5') AND m.allow_in_all=1)) ORDER BY m.created_at DESC LIMIT 100").all();
      // SERVER 4/5 posts are intentionally not included in ALL SERVER.
    } else {
      rows = await env.DB.prepare("SELECT id,room,kind,body,media_key,reply_to,edited_at,created_at FROM messages WHERE room=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100").bind(room).all();
    }
    const out = [];
    for (const m of (rows.results || []).reverse()) {
      const reactions = await env.DB.prepare("SELECT reaction,COUNT(*) AS total FROM reactions WHERE message_id=? GROUP BY reaction").bind(m.id).all();
      out.push({...m,reactions:reactions.results || []});
    }
    return json({messages:out});
  }

  if (path === "/api/messages" && req.method === "POST") {
    if (user.blocked) return json({error:"Akun Anda dibatasi oleh admin. Anda masih dapat membaca chat, tetapi tidak dapat mengirim."},403);
    const b = await req.json(), room = String(b.room || ""), kind = String(b.kind || "text");
    const body = cleanText(b.body,Number(env.MAX_MESSAGE_CHARS || 2000));
    if (!ROOMS.includes(room) || !["text","image","gif","sticker","audio"].includes(kind)) return json({error:"Data pesan tidak valid."},400);
    if (FILTERED_ROOMS.has(room) && hasProfanity(body)) return json({error:"Pesan mengandung kata yang tidak diperbolehkan di room ini."},400);
    if (kind === "text" && !body) return json({error:"Pesan tidak boleh kosong."},400);
    const ts = now(), id = uid();
    const allowInAll = (room === "SERVER 4" || room === "SERVER 5") && !hasProfanity(body) ? 1 : 0;
    await env.DB.prepare("INSERT INTO messages(id,user_id,room,kind,body,media_key,reply_to,created_at,allow_in_all) VALUES(?,?,?,?,?,?,?,?,?)")
      .bind(id,user.id,room,kind,body || null,b.mediaKey || null,b.replyTo || null,ts,allowInAll).run();
    await env.DB.prepare("UPDATE users SET last_active=? WHERE id=?").bind(ts,user.id).run();
    return json({ok:true,id,createdAt:ts});
  }

  if (path === "/api/messages/edit" && req.method === "POST") {
    if (user.blocked) return json({error:"Akun Anda dibatasi oleh admin."},403);
    const b = await req.json(), msg = await env.DB.prepare("SELECT * FROM messages WHERE id=?").bind(b.id).first();
    if (!msg || msg.user_id !== user.id) return json({error:"Pesan tidak ditemukan atau bukan milik Anda."},404);
    const body = cleanText(b.body,Number(env.MAX_MESSAGE_CHARS || 2000));
    if (FILTERED_ROOMS.has(msg.room) && hasProfanity(body)) return json({error:"Pesan mengandung kata yang tidak diperbolehkan."},400);
    await env.DB.prepare("UPDATE messages SET body=?,edited_at=? WHERE id=?").bind(body,now(),msg.id).run();
    return json({ok:true});
  }

  if (path === "/api/messages/delete" && req.method === "POST") {
    if (user.blocked) return json({error:"Akun Anda dibatasi oleh admin."},403);
    const b = await req.json(), msg = await env.DB.prepare("SELECT * FROM messages WHERE id=?").bind(b.id).first();
    if (!msg || (msg.user_id !== user.id && !isAdmin(user,env))) return json({error:"Tidak diizinkan."},403);
    await env.DB.prepare("UPDATE messages SET deleted_at=?,body=NULL,media_key=NULL WHERE id=?").bind(now(),msg.id).run();
    return json({ok:true});
  }

  if (path === "/api/react" && req.method === "POST") {
    if (user.blocked) return json({error:"Akun Anda dibatasi oleh admin."},403);
    const b = await req.json(), reaction = cleanText(b.reaction,16);
    if (!b.id || !reaction) return json({error:"Reaksi tidak valid."},400);
    await env.DB.prepare("INSERT OR IGNORE INTO reactions(message_id,user_id,reaction,created_at) VALUES(?,?,?,?)")
      .bind(b.id,user.id,reaction,now()).run();
    return json({ok:true});
  }

  if (path.startsWith("/api/admin/")) {
    if (!isAdmin(user,env)) return json({error:"Akses admin ditolak."},403);
    if (path === "/api/admin/users" && req.method === "GET") {
      const rows = await env.DB.prepare("SELECT id,phone,blocked,block_reason,created_at,last_active FROM users ORDER BY created_at DESC LIMIT 500").all();
      return json({users:rows.results || []});
    }
    if (path === "/api/admin/block" && req.method === "POST") {
      const b = await req.json(), blocked = b.blocked ? 1 : 0;
      await env.DB.prepare("UPDATE users SET blocked=?,block_reason=? WHERE phone=?")
        .bind(blocked,blocked ? cleanText(b.reason,160) : null,cleanText(b.phone,20)).run();
      return json({ok:true});
    }
    if (path === "/api/admin/announcement" && req.method === "POST") {
      const b = await req.json(), body = cleanText(b.body,1000);
      if (!body) return json({error:"Pengumuman kosong."},400);
      await env.DB.prepare("INSERT INTO announcements(id,body,created_at) VALUES(?,?,?)").bind(uid(),body,now()).run();
      return json({ok:true});
    }
    if (path === "/api/admin/settings" && req.method === "POST") {
      const b = await req.json();
      if (b.key !== "background_jpg" || typeof b.value !== "string" || !b.value.startsWith("backgrounds/"))
        return json({error:"Pengaturan tidak valid."},400);
      await env.DB.prepare("INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at")
        .bind(b.key,b.value,now()).run();
      return json({ok:true});
    }
  }

  if (path === "/api/announcements" && req.method === "GET") {
    const rows = await env.DB.prepare("SELECT body,created_at FROM announcements WHERE active=1 ORDER BY created_at DESC LIMIT 10").all();
    return json({announcements:rows.results || []});
  }

  if (path === "/api/presence/heartbeat" && req.method === "POST") {
    if (user.blocked) { /* blocked accounts may still read and stay visible as online */ }
    const ts = now();
    await env.DB.prepare("INSERT INTO presence(user_id,connected_at,heartbeat_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET heartbeat_at=excluded.heartbeat_at")
      .bind(user.id,ts,ts).run();
    await env.DB.prepare("UPDATE users SET last_active=? WHERE id=?").bind(ts,user.id).run();
    return json({ok:true});
  }
  if (path === "/api/presence/count" && req.method === "GET") {
    await env.DB.prepare("DELETE FROM presence WHERE heartbeat_at < ?").bind(now()-75).run();
    const n = await env.DB.prepare("SELECT COUNT(*) AS total FROM presence WHERE heartbeat_at >= ?").bind(now()-75).first();
    return json({online:n?.total || 0});
  }

  if (path === "/api/media" && req.method === "POST") {
    if (user.blocked) return json({error:"Akun Anda dibatasi oleh admin."},403);
    const form = await req.formData(), file = form.get("file"), purpose = String(form.get("purpose") || "chat");
    if (!(file instanceof File)) return json({error:"File tidak ditemukan."},400);
    const max = Number(env.MAX_UPLOAD_BYTES || 5242880);
    if (file.size > max) return json({error:"Ukuran file melewati batas 5 MB."},413);
    const allowed = purpose === "background" ? ["image/jpeg"] : ["image/jpeg","image/png","image/webp","image/gif","audio/webm","audio/ogg","audio/mpeg"];
    if (!allowed.includes(file.type)) return json({error:"Format file tidak didukung."},415);
    const isAdminUser = isAdmin(user,env);
    if (purpose === "background" && !isAdminUser) return json({error:"Hanya admin yang dapat mengganti background."},403);
    const key = (purpose === "background" ? "backgrounds/" : "uploads/") + uid();
    await env.MEDIA.put(key,file.stream(),{httpMetadata:{contentType:file.type}});
    return json({ok:true,key});
  }

  if (path === "/api/background" && req.method === "GET") {
    const s = await env.DB.prepare("SELECT value FROM settings WHERE key='background_jpg'").first();
    return json({key:s?.value || null});
  }
  return json({error:"Endpoint tidak ditemukan."},404);
}
export default {
  async fetch(req,env) {
    try { return cors(req,await route(req,env)); }
    catch (e) { return cors(req,json({error:"Terjadi kesalahan server.",detail:env.ENVIRONMENT === "development" ? String(e) : undefined},500)); }
  },
  async scheduled(event,env,ctx) {
    const days = Math.max(30,Number(env.MESSAGE_RETENTION_DAYS || 180));
    ctx.waitUntil((async()=>{
      await env.DB.prepare("DELETE FROM presence WHERE heartbeat_at < ?").bind(now()-75).run();
      // Message retention is deliberately not destructive by default; set MESSAGE_RETENTION_DAYS only after publishing the policy to users.
      await env.DB.prepare("DELETE FROM reports WHERE created_at < ? AND status != 'open'").bind(now()-days*86400).run();
    })());
  }
};
