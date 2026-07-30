import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod";
import { useAuth } from "@/hooks/use-auth";
import { StripeEmbeddedCheckout } from "@/components/StripeEmbeddedCheckout";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import { PLAN_LIMITS, type PlanTier } from "@/lib/plans";

const search = z.object({
  plan: z.enum(["basic", "plus"]).default("basic"),
});

export const Route = createFileRoute("/checkout")({
  validateSearch: (s) => search.parse(s),
  component: CheckoutPage,
});

function CheckoutPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const { plan } = Route.useSearch() as { plan: PlanTier };
  const priceId = plan === "plus" ? "plus_monthly" : "basic_monthly";

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/auth" });
  }, [user, loading, navigate]);

  if (loading || !user) {
    return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Carregando…</div>;
  }

  const returnUrl = `${window.location.origin}/checkout/return?session_id={CHECKOUT_SESSION_ID}`;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <PaymentTestModeBanner />
      <header className="mx-auto max-w-4xl px-6 py-6 flex items-center justify-between">
        <Link to="/" className="font-serif text-2xl">Lente.Galeria</Link>
        <Link to="/app" className="text-sm text-muted-foreground hover:text-foreground">Cancelar</Link>
      </header>
      <main className="mx-auto max-w-4xl px-6 pb-16">
        <h1 className="font-serif text-4xl">Finalizar contratação</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Plano <span className="font-semibold text-foreground">{PLAN_LIMITS[plan].label}</span> — {PLAN_LIMITS[plan].price}.
          Após o pagamento, o administrador irá liberar seu acesso.
        </p>
        <div className="mt-8 rounded-2xl border border-border bg-card overflow-hidden">
          <StripeEmbeddedCheckout priceId={priceId} returnUrl={returnUrl} />
        </div>
      </main>
    </div>
  );
}
