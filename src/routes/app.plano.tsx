import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, CreditCard, CalendarClock, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import {
  getMySubscription,
  setSubscriptionCancelation,
  createPortalSession,
} from "@/utils/payments.functions";
import { getStripeEnvironment } from "@/lib/stripe";
import { PLAN_LIMITS, formatBytes, type PlanTier } from "@/lib/plans";

export const Route = createFileRoute("/app/plano")({
  head: () => ({
    meta: [
      { title: "Seu plano — Lente.Galeria" },
      {
        name: "description",
        content:
          "Veja seu plano atual, a data de renovação da assinatura e cancele quando quiser mantendo o acesso até o fim do período pago.",
      },
      { property: "og:title", content: "Seu plano — Lente.Galeria" },
      {
        property: "og:description",
        content: "Plano, renovação e cancelamento da sua assinatura Lente.Galeria.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PlanPage,
});

type SubInfo = Awaited<ReturnType<typeof getMySubscription>>;

const fmtDate = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" })
    : "—";

const STATUS_LABEL: Record<string, string> = {
  active: "Ativa",
  trialing: "Período de teste",
  past_due: "Pagamento pendente",
  canceled: "Cancelada",
  unpaid: "Não paga",
  incomplete: "Incompleta",
};

function PlanPage() {
  const fetchSub = useServerFn(getMySubscription);
  const setCancel = useServerFn(setSubscriptionCancelation);
  const openPortal = useServerFn(createPortalSession);

  const [info, setInfo] = useState<SubInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const load = async () => {
    try {
      setInfo(await fetchSub({}));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível carregar sua assinatura");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const sub = info?.subscription ?? null;
  const plan = (info?.plan ?? "basic") as PlanTier;
  const limits = PLAN_LIMITS[plan] ?? PLAN_LIMITS.basic;
  const cancelAtPeriodEnd = !!sub?.cancel_at_period_end;

  const onToggleCancel = async (cancel: boolean) => {
    setBusy(true);
    try {
      const res = await setCancel({ data: { cancel } });
      if ("error" in res) {
        toast.info("Nenhuma assinatura ativa encontrada.");
      } else {
        toast.success(
          cancel
            ? "Cancelamento agendado. Seu acesso continua até o fim do período pago."
            : "Assinatura reativada. A renovação automática voltou a valer.",
        );
        await load();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível atualizar a assinatura");
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  const onPortal = async () => {
    try {
      const result = await openPortal({
        data: { returnUrl: window.location.origin + "/app/plano", environment: getStripeEnvironment() },
      });
      if (typeof result !== "string") {
        toast.info("Você ainda não possui uma assinatura ativa.");
        return;
      }
      window.open(result, "_blank");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível abrir o portal de cobrança");
    }
  };

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Link to="/app" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3 w-3" /> Voltar aos eventos
      </Link>

      <h1 className="mt-6 font-serif text-4xl">Seu plano</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Acompanhe sua assinatura, a próxima renovação e cancele quando quiser.
      </p>

      {loading ? (
        <p className="mt-10 text-sm text-muted-foreground">Carregando…</p>
      ) : (
        <div className="mt-8 space-y-6">
          <section className="rounded-2xl border border-border bg-card/40 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.25em] text-primary">Plano atual</p>
                <p className="mt-1 font-serif text-3xl">{limits.label}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {limits.price} · até {formatBytes(limits.bytes)} por evento
                </p>
              </div>
              <span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
                {sub ? (STATUS_LABEL[sub.status] ?? sub.status) : "Sem assinatura ativa"}
              </span>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card/40 p-6">
            <div className="flex items-center gap-2 text-sm">
              <CalendarClock className="h-4 w-4 text-primary" />
              <span className="font-medium">
                {cancelAtPeriodEnd ? "Acesso disponível até" : "Próxima renovação"}
              </span>
            </div>
            <p className="mt-2 font-serif text-2xl">{fmtDate(sub?.current_period_end)}</p>
            {sub?.current_period_start && (
              <p className="mt-1 text-xs text-muted-foreground">
                Período atual iniciado em {fmtDate(sub.current_period_start)}
              </p>
            )}
            {cancelAtPeriodEnd && (
              <div className="mt-4 flex gap-3 rounded-xl border border-primary/40 bg-primary/10 p-4 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <p>
                  Sua assinatura está cancelada e <strong>não será renovada</strong>. Você continua com
                  acesso completo às suas galerias até {fmtDate(sub?.current_period_end)}; depois dessa
                  data o painel fica indisponível.
                </p>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-card/40 p-6">
            <p className="text-sm font-medium">Gerenciar assinatura</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Atualize a forma de pagamento, veja recibos ou cancele a renovação.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                onClick={onPortal}
                className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs hover:bg-secondary"
              >
                <CreditCard className="h-3 w-3" /> Portal de cobrança
              </button>

              {sub && !cancelAtPeriodEnd && (
                <button
                  onClick={() => setConfirming(true)}
                  disabled={busy}
                  className="rounded-full border border-destructive/50 px-4 py-2 text-xs text-destructive hover:bg-destructive/10 disabled:opacity-50"
                >
                  Cancelar assinatura
                </button>
              )}

              {sub && cancelAtPeriodEnd && (
                <button
                  onClick={() => onToggleCancel(false)}
                  disabled={busy}
                  className="rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? "Reativando…" : "Reativar renovação"}
                </button>
              )}
            </div>

            {!sub && (
              <p className="mt-4 text-xs text-muted-foreground">
                Não encontramos uma assinatura vinculada à sua conta.
              </p>
            )}
          </section>
        </div>
      )}

      {confirming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-6">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6">
            <h2 className="font-serif text-2xl">Cancelar assinatura?</h2>
            <p className="mt-3 text-sm text-muted-foreground">
              Você mantém acesso total até <strong>{fmtDate(sub?.current_period_end)}</strong>, fim do
              período já pago. Não haverá nova cobrança e, após essa data, suas galerias deixam de ficar
              disponíveis no painel. Você pode reativar a qualquer momento antes do vencimento.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setConfirming(false)}
                className="rounded-full border border-border px-4 py-2 text-xs hover:bg-secondary"
              >
                Manter assinatura
              </button>
              <button
                onClick={() => onToggleCancel(true)}
                disabled={busy}
                className="rounded-full bg-destructive px-4 py-2 text-xs font-medium text-destructive-foreground hover:opacity-90 disabled:opacity-50"
              >
                {busy ? "Cancelando…" : "Confirmar cancelamento"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
