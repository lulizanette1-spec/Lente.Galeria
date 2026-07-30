import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/checkout/return")({
  validateSearch: (s: Record<string, unknown>): { session_id?: string } => ({
    session_id: typeof s.session_id === "string" ? s.session_id : undefined,
  }),
  component: CheckoutReturn,
});

function CheckoutReturn() {
  const { session_id } = Route.useSearch();
  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center px-6">
      <div className="max-w-lg text-center space-y-4">
        <CheckCircle2 className="mx-auto h-14 w-14 text-primary" />
        <h1 className="font-serif text-4xl">Pagamento recebido</h1>
        <p className="text-sm text-muted-foreground">
          Obrigado! Sua assinatura foi registrada. O acesso será liberado pelo administrador em breve.
          Você receberá uma confirmação por email.
        </p>
        {session_id && (
          <p className="text-[11px] text-muted-foreground/70">Sessão: {session_id}</p>
        )}
        <div className="flex justify-center gap-3 pt-2">
          <Link to="/app" className="rounded-lg bg-primary px-5 py-3 text-sm font-medium text-primary-foreground">
            Ir para o painel
          </Link>
          <Link to="/" className="rounded-lg border border-border px-5 py-3 text-sm">Voltar ao início</Link>
        </div>
      </div>
    </div>
  );
}
