// Server-only Google Drive helpers. NEVER import from client code.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const DRIVE_API = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

export function getDriveRedirectUri(origin: string) {
  return `${origin}/api/public/drive/callback`;
}

export function buildAuthUrl(origin: string, state: string) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_DRIVE_CLIENT_ID!,
    redirect_uri: getDriveRedirectUri(origin),
    response_type: "code",
    scope: "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly",
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export async function exchangeCodeForTokens(code: string, origin: string) {
  const body = new URLSearchParams({
    code,
    client_id: process.env.GOOGLE_DRIVE_CLIENT_ID!,
    client_secret: process.env.GOOGLE_DRIVE_CLIENT_SECRET!,
    redirect_uri: getDriveRedirectUri(origin),
    grant_type: "authorization_code",
  });
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) throw new Error(`Drive token exchange failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    scope: string;
  };
}

async function refreshAccessToken(refreshToken: string) {
  const body = new URLSearchParams({
    client_id: process.env.GOOGLE_DRIVE_CLIENT_ID!,
    client_secret: process.env.GOOGLE_DRIVE_CLIENT_SECRET!,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) throw new Error(`Drive token refresh failed: ${res.status}`);
  return (await res.json()) as { access_token: string; expires_in: number };
}

export async function getValidAccessToken(userId: string) {
  const { data: tok } = await supabaseAdmin
    .from("drive_tokens").select("*").eq("user_id", userId).maybeSingle();
  if (!tok) return null;
  const now = Date.now();
  const exp = tok.expires_at ? new Date(tok.expires_at).getTime() : 0;
  if (tok.access_token && exp > now + 60_000) return tok.access_token;
  const fresh = await refreshAccessToken(tok.refresh_token);
  const expires_at = new Date(now + fresh.expires_in * 1000).toISOString();
  await supabaseAdmin.from("drive_tokens").update({
    access_token: fresh.access_token,
    expires_at,
  }).eq("user_id", userId);
  return fresh.access_token;
}

async function ensureFolder(accessToken: string, name: string, parentId?: string): Promise<string> {
  const q = encodeURIComponent(
    `name='${name.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false` +
    (parentId ? ` and '${parentId}' in parents` : "")
  );
  const search = await fetch(`${DRIVE_API}/files?q=${q}&fields=files(id,name)&spaces=drive`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await search.json();
  if (data.files?.[0]) return data.files[0].id;
  const create = await fetch(`${DRIVE_API}/files`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: parentId ? [parentId] : undefined,
    }),
  });
  const created = await create.json();
  return created.id;
}

export async function uploadPhotoToDrive(opts: {
  userId: string;
  eventName: string;
  type: string; // preview | final
  storagePath: string;
  fileName: string;
}) {
  const accessToken = await getValidAccessToken(opts.userId);
  if (!accessToken) return null;
  // Ensure folder structure: Lente Backup / <event> / <type>
  const root = await ensureFolder(accessToken, "Lente Backup");
  const eventFolder = await ensureFolder(accessToken, opts.eventName, root);
  const typeFolder = await ensureFolder(
    accessToken, opts.type === "final" ? "Finais" : "Prévias", eventFolder
  );

  // Download from Supabase storage
  const { data: blob, error } = await supabaseAdmin.storage
    .from("photos").download(opts.storagePath);
  if (error || !blob) throw new Error(`Storage download failed: ${error?.message}`);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const contentType = blob.type || "image/jpeg";

  // Multipart upload
  const boundary = `----lente${Math.random().toString(36).slice(2)}`;
  const metadata = JSON.stringify({ name: opts.fileName, parents: [typeFolder] });
  const enc = new TextEncoder();
  const head = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`
  );
  const tail = enc.encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head); body.set(bytes, head.length); body.set(tail, head.length + bytes.length);

  const res = await fetch(`${DRIVE_UPLOAD}?uploadType=multipart&fields=id`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!res.ok) throw new Error(`Drive upload failed: ${res.status} ${await res.text()}`);
  const { id } = await res.json();
  return id as string;
}

export function parseDriveFolderId(input: string): string | null {
  const trimmed = input.trim();
  // direct id
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return trimmed;
  const m1 = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (m1) return m1[1];
  const m2 = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m2) return m2[1];
  return null;
}

export type DriveFileMeta = { id: string; name: string; mimeType: string };

export async function listImagesInFolder(accessToken: string, folderId: string): Promise<DriveFileMeta[]> {
  const all: DriveFileMeta[] = [];
  let pageToken: string | undefined;
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false and mimeType contains 'image/'`);
  do {
    const url = `${DRIVE_API}/files?q=${q}&fields=nextPageToken,files(id,name,mimeType)&pageSize=1000${pageToken ? `&pageToken=${pageToken}` : ""}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) throw new Error(`Drive list failed: ${res.status} ${await res.text()}`);
    const data = (await res.json()) as { files?: DriveFileMeta[]; nextPageToken?: string };
    if (data.files) all.push(...data.files);
    pageToken = data.nextPageToken;
  } while (pageToken);
  return all;
}

export async function downloadDriveFile(accessToken: string, fileId: string): Promise<{ bytes: Uint8Array; contentType: string }> {
  const res = await fetch(`${DRIVE_API}/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Drive download failed: ${res.status}`);
  const contentType = res.headers.get("content-type") || "image/jpeg";
  const bytes = new Uint8Array(await res.arrayBuffer());
  return { bytes, contentType };
}

export { getValidAccessToken as _getValidAccessToken };
