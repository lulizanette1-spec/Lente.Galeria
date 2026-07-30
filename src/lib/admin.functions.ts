import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { createStripeClient, getStripeErrorMessage } from "@/lib/stripe.server";

async function assertAdmin(userId: string) {
  const { data } = await supabaseAdmin
    .from("user_roles").select("role")
    .eq("user_id", userId).eq("role", "admin").maybeSingle();
  if (!data) throw new Error("Forbidden");
}

async function logAction(
  adminUserId: string,
  action: string,
  targetUserId?: string,
  details: Record<string, string> = {},
) {
  await supabaseAdmin.from("admin_actions").insert({
    admin_user_id: adminUserId,
    target_user_id: targetUserId ?? null,
    action,
    details,
  });
}

export const adminUpdateApprovalStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      userId: z.string().uuid(),
      status: z.enum(["pending", "approved", "blocked"]),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { error } = await supabaseAdmin.from("profiles")
      .update({ approval_status: data.status })
      .eq("user_id", data.userId);
    if (error) throw new Error(error.message);
    await logAction(context.userId, `status:${data.status}`, data.userId);
    return { ok: true };
  });

export const adminUpdatePlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      userId: z.string().uuid(),
      plan: z.enum(["basic", "plus"]),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { error } = await supabaseAdmin.from("profiles")
      .update({ plan: data.plan })
      .eq("user_id", data.userId);
    if (error) throw new Error(error.message);
    await logAction(context.userId, `plano:${data.plan}`, data.userId);
    return { ok: true };
  });

/** Cancela a assinatura do fotógrafo ao fim do período já pago. */
export const adminCancelSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      userId: z.string().uuid(),
      environment: z.enum(["sandbox", "live"]),
    }).parse(d)
  )
  .handler(async ({ data, context }): Promise<{ ok: true; endsAt: string | null } | { error: string }> => {
    await assertAdmin(context.userId);
    const { data: sub } = await supabaseAdmin
      .from("subscriptions")
      .select("stripe_subscription_id, current_period_end")
      .eq("user_id", data.userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!sub?.stripe_subscription_id) return { error: "Este fotógrafo não tem assinatura ativa." };

    try {
      const stripe = createStripeClient(data.environment);
      await stripe.subscriptions.update(sub.stripe_subscription_id, {
        cancel_at_period_end: true,
      });
      await supabaseAdmin.from("subscriptions")
        .update({ cancel_at_period_end: true })
        .eq("stripe_subscription_id", sub.stripe_subscription_id);
      await logAction(context.userId, "cancelamento:fim-do-periodo", data.userId, {
        subscription: sub.stripe_subscription_id,
      });
      return { ok: true, endsAt: sub.current_period_end };
    } catch (error) {
      return { error: getStripeErrorMessage(error) };
    }
  });

export type AdminPhotographer = {
  id: string;
  user_id: string;
  studio_name: string | null;
  approval_status: "pending" | "approved" | "blocked";
  plan: "basic" | "plus";
  phone: string | null;
  email: string | null;
  created_at: string;
  subscription_status: string | null;
  cancel_at_period_end: boolean;
  current_period_end: string | null;
};

export const adminListPhotographers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ rows: AdminPhotographer[] }> => {
    await assertAdmin(context.userId);

    const [{ data: profiles, error }, { data: subs }, users] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("id, user_id, studio_name, approval_status, plan, phone, created_at")
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("subscriptions")
        .select("user_id, status, cancel_at_period_end, current_period_end, created_at")
        .order("created_at", { ascending: false }),
      supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);
    if (error) throw new Error(error.message);

    const emailByUser = new Map<string, string | null>(
      (users.data?.users ?? []).map((u) => [u.id, u.email ?? null]),
    );
    const subByUser = new Map<string, { status: string; cancel_at_period_end: boolean | null; current_period_end: string | null }>();
    for (const s of subs ?? []) {
      if (!subByUser.has(s.user_id)) subByUser.set(s.user_id, s as never);
    }

    return {
      rows: (profiles ?? []).map((p) => {
        const sub = subByUser.get(p.user_id);
        return {
          ...(p as Omit<AdminPhotographer, "email" | "subscription_status" | "cancel_at_period_end" | "current_period_end">),
          email: emailByUser.get(p.user_id) ?? null,
          subscription_status: sub?.status ?? null,
          cancel_at_period_end: !!sub?.cancel_at_period_end,
          current_period_end: sub?.current_period_end ?? null,
        };
      }),
    };
  });

export type AdminPayment = {
  id: string;
  created: number;
  amount: number;
  currency: string;
  status: string;
  email: string | null;
  description: string | null;
  method: string;
};

export const adminListPayments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ environment: z.enum(["sandbox", "live"]) }).parse(d)
  )
  .handler(async ({ data, context }): Promise<{ rows: AdminPayment[] } | { error: string }> => {
    await assertAdmin(context.userId);
    try {
      const stripe = createStripeClient(data.environment);
      const invoices = await stripe.invoices.list({ limit: 100, expand: ["data.customer"] });
      const rows: AdminPayment[] = invoices.data.map((inv) => ({
        id: inv.id ?? "",
        created: inv.created,
        amount: (inv.amount_due ?? 0) / 100,
        currency: (inv.currency ?? "brl").toUpperCase(),
        status:
          inv.status === "paid" ? "confirmado"
            : inv.status === "open" || inv.status === "draft" ? "pendente"
              : inv.status === "uncollectible" || inv.status === "void" ? "falhou"
                : String(inv.status ?? "—"),
        email: inv.customer_email
          ?? (inv.customer && typeof inv.customer === "object" && "email" in inv.customer
            ? (inv.customer.email as string | null)
            : null),
        description: inv.lines?.data?.[0]?.description ?? null,
        method: "cartão",
      }));
      return { rows };
    } catch (error) {
      return { error: getStripeErrorMessage(error) };
    }
  });

export type AdminAction = {
  id: string;
  admin_user_id: string;
  target_user_id: string | null;
  action: string;
  created_at: string;
};

export const adminListActions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ rows: AdminAction[] }> => {
    await assertAdmin(context.userId);
    const { data, error } = await supabaseAdmin
      .from("admin_actions")
      .select("id, admin_user_id, target_user_id, action, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return { rows: (data ?? []) as AdminAction[] };
  });
