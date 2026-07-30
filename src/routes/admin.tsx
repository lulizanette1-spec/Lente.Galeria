import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, Ban, RotateCcw, Search, XCircle } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  adminListPhotographers,
  adminUpdateApprovalStatus,
  adminUpdatePlan,
  adminCancelSubscription,
  adminListPayments,
  adminListActions,
  type AdminPhotographer,
  type AdminPayment,
  type AdminAction,
} from "@/lib/admin.functions";
import { getStripeEnvironment } from "@/lib/stripe";
import { toast } from "sonner";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Administração — Lente.Galeria" },
      { name: "description", content: "Área administrativa: fotógrafos, planos, pagamentos e leads." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPage,
});

type Tab = "overview" | "photographers" | "payments" | "leads" | "log";

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Visão geral" },
  { id: "photographers", label: "Fotógrafos" },
  { id: "payments", label: "Pagamentos" },
  { id: "leads", label: "Leads" },
  { id: "log", label: "Histórico" },
];

const statusLabel: Record<string, string> = {
  pending: "Pendente",
  approved: "Ativo",
  blocked: "Bloqueado",
};

function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "approved" ? "bg-primary/15 text-primary border-primary/30"
      : status === "blocked" ? "bg-destructive/15 text-destructive border-destructive/30"
        : "bg-secondary text-muted-foreground border-border";
  return (
    <span className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${tone}`}>
      {statusLabel[status] ?? status}
    </span>
  );
}

function AdminPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const listFn = useServerFn(adminListPhotographers);
  const updateStatusFn = useServerFn(adminUpdateApprovalStatus);
  const updatePlanFn = useServerFn(adminUpdatePlan);
  const cancelFn = useServerFn(adminCancelSubscription);
  const paymentsFn = useServerFn(adminListPayments);
  const actionsFn = useServerFn(adminListActions);

  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [rows, setRows] = useState<AdminPhotographer[]>([]);
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [actions, setActions] = useState<AdminAction[]>([]);
  const [tab, setTab] = useState<Tab>("overview");
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "blocked">("all");
  const [query, setQuery] = useState("");
  const [payFilter, setPayFilter] = useState<"all" | "confirmado" | "pendente" | "falhou">("all");

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/auth" });
  }, [user, loading, navigate]);

  useEffect(() => {
    (async () => {
      if (!user) return;
      const { data } = await supabase.from("user_roles")
        .select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle();
      setIsAdmin(!!data);
    })();
  }, [user]);

  const load = async (opts: { focusPending?: boolean } = {}) => {
    try {
      const { rows } = await listFn({});
      setRows(rows);
      const log = await actionsFn({});
      setActions(log.rows);
      if (opts.focusPending && rows.some((r) => r.approval_status === "pending")) {
        setTab("photographers");
        setFilter("pending");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao carregar");
    }
  };

  useEffect(() => { if (isAdmin) load({ focusPending: true }); }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || tab !== "payments" || payments.length) return;
    (async () => {
      try {
        const result = await paymentsFn({ data: { environment: getStripeEnvironment() } });
        if ("error" in result) throw new Error(result.error);
        setPayments(result.rows);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Erro ao carregar pagamentos");
      }
    })();
  }, [isAdmin, tab]);

  const updateStatus = async (userId: string, status: AdminPhotographer["approval_status"]) => {
    try {
      await updateStatusFn({ data: { userId, status } });
      toast.success("Atualizado");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro");
    }
  };

  const updatePlan = async (userId: string, plan: AdminPhotographer["plan"]) => {
    try {
      await updatePlanFn({ data: { userId, plan } });
      toast.success(`Plano alterado para ${plan === "plus" ? "Plus" : "Basic"}`);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro");
    }
  };

  const cancelPlan = async (r: AdminPhotographer) => {
    if (!confirm(`Cancelar o plano de ${r.studio_name || r.email}? O acesso continua até o fim do período já pago.`)) return;
    try {
      const result = await cancelFn({ data: { userId: r.user_id, environment: getStripeEnvironment() } });
      if ("error" in result) throw new Error(result.error);
      toast.success(
        result.endsAt
          ? `Cancelado. Acesso até ${new Date(result.endsAt).toLocaleDateString("pt-BR")}.`
          : "Cancelamento agendado para o fim do período pago.",
      );
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao cancelar");
    }
  };

  const emailById = useMemo(
    () => new Map(rows.map((r) => [r.user_id, r.email ?? r.studio_name ?? r.user_id])),
    [rows],
  );

  const search = (r: AdminPhotographer) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [r.studio_name, r.email, r.phone].some((v) => v?.toLowerCase().includes(q));
  };

  if (loading || isAdmin === null) {
    return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Carregando…</div>;
  }
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 text-center">
        <h1 className="font-serif text-3xl">Acesso negado</h1>
        <p className="text-muted-foreground">Esta área é exclusiva do administrador da plataforma.</p>
        <Link to="/app" className="text-sm text-primary underline">Voltar</Link>
      </div>
    );
  }

  const visible = rows.filter((r) => (filter === "all" || r.approval_status === filter) && search(r));
  const visiblePayments = payments.filter((p) => payFilter === "all" || p.status === payFilter);

  const stats = {
    active: rows.filter((r) => r.approval_status === "approved").length,
    blocked: rows.filter((r) => r.approval_status === "blocked").length,
    pending: rows.filter((r) => r.approval_status === "pending").length,
    basic: rows.filter((r) => r.plan === "basic").length,
    plus: rows.filter((r) => r.plan === "plus").length,
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <Link to="/app" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> App
          </Link>
          <span className="font-serif text-xl">Administração</span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-wrap gap-2 border-b border-border">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`-mb-px border-b-2 px-4 py-3 text-sm ${
                tab === t.id ? "border-primary" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "overview" && (
          <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { label: "Fotógrafos ativos", value: stats.active },
              { label: "Aguardando aprovação", value: stats.pending },
              { label: "Contas bloqueadas", value: stats.blocked },
              { label: "Plano Basic", value: stats.basic },
              { label: "Plano Plus", value: stats.plus },
              { label: "Total cadastrado", value: rows.length },
            ].map((c) => (
              <div key={c.label} className="rounded-2xl border border-border bg-card p-6">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">{c.label}</p>
                <p className="mt-3 font-serif text-4xl">{c.value}</p>
              </div>
            ))}
          </section>
        )}

        {tab === "photographers" && (
          <section className="mt-8">
            <div className="flex flex-wrap items-center gap-2">
              {(["all", "pending", "approved", "blocked"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setFilter(s)}
                  className={`rounded-full border px-3 py-1.5 text-xs ${
                    filter === s ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
                  }`}
                >
                  {s === "all" ? "Todos" : statusLabel[s]}
                </button>
              ))}
              <div className="ml-auto flex items-center gap-2 rounded-full border border-border px-3 py-1.5">
                <Search className="h-3.5 w-3.5 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar nome, email ou telefone"
                  className="w-56 bg-transparent text-xs outline-none"
                />
              </div>
            </div>

            {visible.length === 0 ? (
              <div className="mt-8 rounded-2xl border border-dashed border-border bg-card/40 py-16 text-center text-muted-foreground">
                Nenhum fotógrafo nesta lista.
              </div>
            ) : (
              <ul className="mt-6 divide-y divide-border rounded-2xl border border-border bg-card">
                {visible.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-serif text-xl">{r.studio_name || "(sem nome)"}</p>
                        <StatusBadge status={r.approval_status} />
                        {r.cancel_at_period_end && (
                          <span className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground">
                            Cancelamento agendado
                            {r.current_period_end ? ` — até ${new Date(r.current_period_end).toLocaleDateString("pt-BR")}` : ""}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {r.email || "sem email"} · {r.phone || "sem telefone"} · cadastro em{" "}
                        {new Date(r.created_at).toLocaleDateString("pt-BR")}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={r.plan}
                        onChange={(e) => updatePlan(r.user_id, e.target.value as AdminPhotographer["plan"])}
                        className="rounded-lg border border-border bg-background px-3 py-2 text-xs"
                        title="Plano"
                      >
                        <option value="basic">Basic — 800 MB/evento</option>
                        <option value="plus">Plus — 2 TB/evento</option>
                      </select>
                      {r.approval_status !== "approved" && (
                        <button
                          onClick={() => updateStatus(r.user_id, "approved")}
                          className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground"
                        >
                          <Check className="h-3 w-3" /> {r.approval_status === "blocked" ? "Desbloquear" : "Aprovar"}
                        </button>
                      )}
                      {r.approval_status !== "blocked" && (
                        <button
                          onClick={() => updateStatus(r.user_id, "blocked")}
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-xs hover:bg-secondary"
                        >
                          <Ban className="h-3 w-3" /> Bloquear
                        </button>
                      )}
                      {r.approval_status !== "pending" && (
                        <button
                          onClick={() => updateStatus(r.user_id, "pending")}
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-xs hover:bg-secondary"
                        >
                          <RotateCcw className="h-3 w-3" /> Pendente
                        </button>
                      )}
                      <button
                        onClick={() => cancelPlan(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-destructive/40 px-3 py-2 text-xs text-destructive hover:bg-destructive/10"
                      >
                        <XCircle className="h-3 w-3" /> Cancelar plano
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {tab === "payments" && (
          <section className="mt-8">
            <div className="flex flex-wrap gap-2">
              {(["all", "confirmado", "pendente", "falhou"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setPayFilter(s)}
                  className={`rounded-full border px-3 py-1.5 text-xs capitalize ${
                    payFilter === s ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
                  }`}
                >
                  {s === "all" ? "Todos" : s}
                </button>
              ))}
            </div>
            {visiblePayments.length === 0 ? (
              <div className="mt-8 rounded-2xl border border-dashed border-border bg-card/40 py-16 text-center text-muted-foreground">
                Nenhuma cobrança encontrada.
              </div>
            ) : (
              <div className="mt-6 overflow-x-auto rounded-2xl border border-border bg-card">
                <table className="w-full text-sm">
                  <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-5 py-3">Data</th>
                      <th className="px-5 py-3">Fotógrafo</th>
                      <th className="px-5 py-3">Plano</th>
                      <th className="px-5 py-3">Valor</th>
                      <th className="px-5 py-3">Forma</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visiblePayments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-5 py-3 font-mono text-xs">
                          {new Date(p.created * 1000).toLocaleDateString("pt-BR")}
                        </td>
                        <td className="px-5 py-3">{p.email || "—"}</td>
                        <td className="px-5 py-3 text-muted-foreground">{p.description || "—"}</td>
                        <td className="px-5 py-3 font-mono text-xs">
                          {p.currency} {p.amount.toFixed(2)}
                        </td>
                        <td className="px-5 py-3">{p.method}</td>
                        <td className="px-5 py-3 capitalize">{p.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {tab === "leads" && (
          <section className="mt-8">
            <div className="flex items-center gap-2 rounded-full border border-border px-3 py-1.5 sm:w-80">
              <Search className="h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar nome, email ou telefone"
                className="w-full bg-transparent text-xs outline-none"
              />
            </div>
            <div className="mt-6 overflow-x-auto rounded-2xl border border-border bg-card">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3">Estúdio</th>
                    <th className="px-5 py-3">Telefone</th>
                    <th className="px-5 py-3">E-mail</th>
                    <th className="px-5 py-3">Plano</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.filter(search).map((r) => (
                    <tr key={r.id}>
                      <td className="px-5 py-3">{r.studio_name || "—"}</td>
                      <td className="px-5 py-3">
                        {r.phone ? (
                          <a
                            className="text-primary underline"
                            href={`https://wa.me/${r.phone.replace(/\D/g, "")}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {r.phone}
                          </a>
                        ) : "—"}
                      </td>
                      <td className="px-5 py-3">{r.email || "—"}</td>
                      <td className="px-5 py-3 capitalize">{r.plan}</td>
                      <td className="px-5 py-3"><StatusBadge status={r.approval_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === "log" && (
          <section className="mt-8">
            {actions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card/40 py-16 text-center text-muted-foreground">
                Nenhuma ação registrada ainda.
              </div>
            ) : (
              <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
                {actions.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
                    <span>
                      <span className="font-medium capitalize">{a.action.replace(":", " → ")}</span>
                      {a.target_user_id && (
                        <span className="text-muted-foreground"> · {emailById.get(a.target_user_id) ?? a.target_user_id}</span>
                      )}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {new Date(a.created_at).toLocaleString("pt-BR")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
