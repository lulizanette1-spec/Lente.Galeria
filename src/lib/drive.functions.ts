import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  buildAuthUrl,
  exchangeCodeForTokens,
  uploadPhotoToDrive,
  getValidAccessToken,
  parseDriveFolderId,
  listImagesInFolder,
  downloadDriveFile,
} from "./drive.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { PLAN_LIMITS, type PlanTier } from "@/lib/plans";

export const getDriveAuthUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { origin: string }) => z.object({ origin: z.string().url() }).parse(d))
  .handler(async ({ data, context }) => {
    // Gera state aleatório (CSRF) e grava no perfil com TTL de 10 min
    const state = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
    const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    await supabaseAdmin.from("profiles")
      .update({ drive_pending_state: state, drive_state_expires_at: expires })
      .eq("user_id", context.userId);
    return { url: buildAuthUrl(data.origin, state) };
  });

export const exchangeDriveCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { code: string; state: string; origin: string }) =>
    z.object({
      code: z.string().min(1).max(2048),
      state: z.string().min(8).max(256),
      origin: z.string().url(),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    // Valida state contra o gravado para este usuário
    const { data: prof } = await supabaseAdmin
      .from("profiles")
      .select("drive_pending_state, drive_state_expires_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    const stored = prof?.drive_pending_state;
    const exp = prof?.drive_state_expires_at ? new Date(prof.drive_state_expires_at).getTime() : 0;
    if (!stored || stored !== data.state || exp < Date.now()) {
      throw new Error("Estado do OAuth inválido ou expirado. Tente conectar o Drive novamente.");
    }
    // Limpa state (uso único)
    await supabaseAdmin.from("profiles")
      .update({ drive_pending_state: null, drive_state_expires_at: null })
      .eq("user_id", context.userId);

    const tokens = await exchangeCodeForTokens(data.code, data.origin);
    const expires_at = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
    await supabaseAdmin.from("drive_tokens").upsert({
      user_id: context.userId,
      refresh_token: tokens.refresh_token,
      access_token: tokens.access_token,
      expires_at,
    }, { onConflict: "user_id" });
    return { ok: true };
  });

export const disconnectDrive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await supabaseAdmin.from("drive_tokens").delete().eq("user_id", context.userId);
    return { ok: true };
  });

export const backupPhotoToDrive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { photoId: string }) =>
    z.object({ photoId: z.string().uuid() }).parse(d)
  )
  .handler(async ({ data, context }) => {
    const { data: photo } = await supabaseAdmin
      .from("photos").select("*, events!inner(name, photographer_id)")
      .eq("id", data.photoId).maybeSingle();
    if (!photo) throw new Error("Photo not found");
    const ev = (photo as { events: { name: string; photographer_id: string } }).events;
    if (ev.photographer_id !== context.userId) throw new Error("Forbidden");
    const driveId = await uploadPhotoToDrive({
      userId: context.userId,
      eventName: ev.name,
      type: photo.type,
      storagePath: photo.storage_path,
      fileName: photo.original_name || `${photo.id}.jpg`,
    });
    if (driveId) {
      await supabaseAdmin.from("photos").update({ drive_file_id: driveId }).eq("id", photo.id);
    }
    return { driveId };
  });

export const importDriveFolder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { eventId: string; folderUrl: string; type: "preview" | "final" }) =>
    z.object({
      eventId: z.string().uuid(),
      folderUrl: z.string().min(1),
      type: z.enum(["preview", "final"]),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    const folderId = parseDriveFolderId(data.folderUrl);
    if (!folderId) throw new Error("Link do Drive inválido");

    const { data: ev } = await supabaseAdmin
      .from("events").select("id, photographer_id")
      .eq("id", data.eventId).maybeSingle();
    if (!ev || ev.photographer_id !== context.userId) throw new Error("Forbidden");

    // Quota check
    const { data: prof } = await supabaseAdmin
      .from("profiles").select("plan").eq("user_id", context.userId).maybeSingle();
    const plan = (prof?.plan as PlanTier) || "basic";
    const limit = PLAN_LIMITS[plan].bytes;
    const { data: usedRows } = await supabaseAdmin
      .from("photos").select("size_bytes").eq("event_id", data.eventId);
    const used = (usedRows || []).reduce((s: number, r: { size_bytes: number | null }) => s + (r.size_bytes || 0), 0);
    let remaining = limit - used;
    if (remaining <= 0) throw new Error(`Limite do plano ${plan === "plus" ? "Plus" : "Basic"} atingido neste evento`);

    const accessToken = await getValidAccessToken(context.userId);
    if (!accessToken) throw new Error("Conecte o Google Drive primeiro");

    const files = await listImagesInFolder(accessToken, folderId);
    if (files.length === 0) return { imported: 0, skipped: 0 };

    // Skip files already imported
    const { data: existing } = await supabaseAdmin
      .from("photos").select("drive_file_id")
      .eq("event_id", data.eventId)
      .in("drive_file_id", files.map((f) => f.id));
    const existingIds = new Set((existing || []).map((r) => r.drive_file_id).filter(Boolean));
    const todo = files.filter((f) => !existingIds.has(f.id));

    const { count } = await supabaseAdmin
      .from("photos").select("*", { count: "exact", head: true }).eq("event_id", data.eventId);
    let position = count || 0;
    let imported = 0;
    let skippedByQuota = 0;

    for (const f of todo) {
      try {
        const { bytes, contentType } = await downloadDriveFile(accessToken, f.id);
        if (bytes.byteLength > remaining) {
          skippedByQuota++;
          continue;
        }
        const ext = (f.name.split(".").pop() || "jpg").toLowerCase();
        const path = `${context.userId}/${data.eventId}/${data.type}/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabaseAdmin.storage
          .from("photos").upload(path, bytes, { contentType, upsert: false });
        if (upErr) throw upErr;
        await supabaseAdmin.from("photos").insert({
          event_id: data.eventId,
          storage_path: path,
          type: data.type,
          original_name: f.name,
          position: position++,
          drive_file_id: f.id,
          size_bytes: bytes.byteLength,
        });
        remaining -= bytes.byteLength;
        imported++;
      } catch (e) {
        console.warn("Drive import skipped", f.name, e);
      }
    }

    return { imported, skipped: files.length - imported, skippedByQuota };
  });
