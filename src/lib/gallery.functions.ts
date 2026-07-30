import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const SIGN_TTL = 60 * 60;

export const getGalleryBySlug = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ slug: z.string().min(1).max(200) }).parse(input)
  )
  .handler(async ({ data }) => {
    const { data: ev } = await supabaseAdmin
      .from("events")
      .select("id, name, slug, status, photographer_id")
      .eq("slug", data.slug)
      .maybeSingle();
    if (!ev) {
      return { event: null, studio: "", logoUrl: null, photos: [] as Array<{ id: string; type: string; url: string }>, selectedIds: [] as string[] };
    }

    const { data: prof } = await supabaseAdmin
      .from("profiles")
      .select("studio_name, logo_url")
      .eq("user_id", ev.photographer_id)
      .maybeSingle();

    const SUPABASE_URL = process.env.SUPABASE_URL!;
    const logoUrl = prof?.logo_url
      ? `${SUPABASE_URL}/storage/v1/object/public/logos/${prof.logo_url}`
      : null;

    const { data: ph } = await supabaseAdmin
      .from("photos")
      .select("id, storage_path, type")
      .eq("event_id", ev.id)
      .order("position");

    // Server-side gate: final photos are only exposed once the photographer
    // marks the event as delivered. Otherwise clients only see previews.
    const visiblePhotos = (ph || []).filter((p) =>
      ev.status === "delivered" ? true : p.type === "preview",
    );

    const photos = await Promise.all(
      visiblePhotos.map(async (p) => {
        const { data: signed } = await supabaseAdmin.storage
          .from("photos")
          .createSignedUrl(p.storage_path, SIGN_TTL);
        return { id: p.id, type: p.type, url: signed?.signedUrl || "" };
      })
    );


    const { data: sel } = await supabaseAdmin
      .from("selections")
      .select("photo_id")
      .eq("event_id", ev.id);

    return {
      event: ev,
      studio: prof?.studio_name ?? "",
      logoUrl,
      photos,
      selectedIds: (sel || []).map((s) => s.photo_id),
    };
  });

export const toggleSelection = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      slug: z.string().min(1).max(200),
      photoId: z.string().uuid(),
      sessionToken: z.string().min(8).max(128),
      action: z.enum(["add", "remove"]),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const { data: ev } = await supabaseAdmin
      .from("events").select("id").eq("slug", data.slug).maybeSingle();
    if (!ev) throw new Error("Evento não encontrado");

    // Confirma que a foto pertence ao evento
    const { data: photo } = await supabaseAdmin
      .from("photos").select("id").eq("id", data.photoId).eq("event_id", ev.id).maybeSingle();
    if (!photo) throw new Error("Foto inválida");

    if (data.action === "add") {
      // Evita duplicar a mesma foto para o mesmo dispositivo.
      // Importante: filtra também por sessionToken (não só event_id +
      // photoId). Sem isso, o primeiro dispositivo a favoritar uma foto
      // bloqueava silenciosamente qualquer outro dispositivo de registrar
      // a própria seleção — e como o "remove" já filtra por sessionToken,
      // o segundo dispositivo nunca conseguia desmarcar (o delete não
      // encontrava a linha, pois ela pertencia a outro token).
      const { data: existing } = await supabaseAdmin
        .from("selections").select("id")
        .eq("event_id", ev.id).eq("photo_id", data.photoId)
        .eq("session_token", data.sessionToken)
        .maybeSingle();
      if (!existing) {
        const { error } = await supabaseAdmin.from("selections").insert({
          event_id: ev.id,
          photo_id: data.photoId,
          session_token: data.sessionToken,
        });
        if (error) throw new Error(error.message);
      }
    } else {
      // Só remove se a seleção foi criada por este dispositivo
      const { error } = await supabaseAdmin
        .from("selections").delete()
        .eq("event_id", ev.id)
        .eq("photo_id", data.photoId)
        .eq("session_token", data.sessionToken);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });
