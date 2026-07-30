import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function sanitize(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 40);
}

export const createEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ name: z.string().trim().min(1).max(120) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const base = sanitize(data.name) || "evento";

    // Cryptographically strong, ~64 bits of entropy in the random part.
    for (let attempt = 0; attempt < 5; attempt++) {
      const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
      const slug = `${base}-${rand}`;
      const { data: inserted, error } = await supabase
        .from("events")
        .insert({ name: data.name.trim(), slug, photographer_id: userId })
        .select("id, slug")
        .maybeSingle();
      if (!error && inserted) return inserted;
      // 23505 = unique_violation — retry with a new random suffix
      if (error && (error as { code?: string }).code !== "23505") {
        throw new Error(error.message);
      }
    }
    throw new Error("Não foi possível gerar um link único. Tente novamente.");
  });
