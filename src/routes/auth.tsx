import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PLAN_LIMITS, type PlanTier } from "@/lib/plans";
import { toast } from "sonner";

export const Route = createFileRoute("/auth")({
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [busy, setBusy] = useState(false);

  // login
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // forgot password flow
  const [forgotEmailSent, setForgotEmailSent] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((c) => c - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const sendResetEmail = async () => {
    if (!email) return toast.error("Digite seu email primeiro");
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + "/reset-password",
      });
      if (error) throw error;
      setForgotEmailSent(true);
      setResendCooldown(60);
      toast.success("Email enviado! Verifique sua caixa de entrada (e o spam).");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar email");
    } finally {
      setBusy(false);
    }
  };

  const onForgotPassword = () => sendResetEmail();

  // signup extra
  const [studio, setStudio] = useState("");
  const [phone, setPhone] = useState("");
  const [plan, setPlan] = useState<PlanTier>("basic");
  const [addr, setAddr] = useState("");
  const [city, setCity] = useState("");
  const [stateUf, setStateUf] = useState("");
  const [zip, setZip] = useState("");
  const [country, setCountry] = useState("BR");

  useEffect(() => {
    if (!loading && user) navigate({ to: "/app" });
  }, [user, loading, navigate]);

  const validSignup = () => {
    if (!email || !password) return "Email e senha obrigatórios";
    if (password.length < 6) return "Senha precisa de pelo menos 6 caracteres";
    if (!studio.trim()) return "Nome do estúdio obrigatório";
    if (!phone.trim()) return "Telefone obrigatório";
    if (!addr.trim() || !city.trim() || !stateUf.trim() || !zip.trim())
      return "Endereço de cobrança completo é obrigatório";
    return null;
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        const err = validSignup();
        if (err) throw new Error(err);
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin + "/app",
            data: {
              studio_name: studio,
              phone,
              plan,
              billing_address_line: addr,
              billing_city: city,
              billing_state: stateUf,
              billing_postal_code: zip,
              billing_country: country,
            },
          },
        });
        if (error) throw error;
        toast.success("Conta criada! Agora finalize o pagamento.");
        // Auto-login (in case email confirmation is disabled) then go to checkout
        await supabase.auth.signInWithPassword({ email, password }).catch(() => {});
        navigate({ to: "/checkout", search: { plan } });
        return;
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      navigate({ to: "/app" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao entrar");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto max-w-6xl px-6 py-6">
        <Link to="/" className="font-serif text-2xl">Lente.Galeria</Link>
      </header>

      <main className="mx-auto max-w-xl px-6 pt-10 pb-16">
        <h1 className="font-serif text-5xl">Área do fotógrafo</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {mode === "login"
            ? "Entre para gerenciar seus eventos."
            : "Crie sua conta, escolha o plano e cadastre o cartão de cobrança."}
        </p>

        <form onSubmit={onSubmit} className="mt-8 space-y-5">
          {mode === "signup" && (
            <>
              <Section title="Plano">
                <div className="grid gap-3 sm:grid-cols-2">
                  {(Object.keys(PLAN_LIMITS) as PlanTier[]).map((p) => (
                    <button
                      type="button"
                      key={p}
                      onClick={() => setPlan(p)}
                      className={`rounded-xl border p-4 text-left transition-colors ${
                        plan === p ? "border-primary bg-card" : "border-border bg-card/40 hover:border-muted-foreground"
                      }`}
                    >
                      <p className="font-serif text-xl">{PLAN_LIMITS[p].label}</p>
                      <p className="text-xs text-muted-foreground">{PLAN_LIMITS[p].price}</p>
                      <p className="mt-2 text-xs">
                        {p === "basic" ? "800 MB por evento" : "2 TB por evento"}
                      </p>
                    </button>
                  ))}
                </div>
              </Section>

              <Section title="Dados do estúdio">
                <Field label="Nome do estúdio" value={studio} onChange={setStudio} />
                <Field label="Telefone (WhatsApp)" value={phone} onChange={setPhone} placeholder="55 54 9 9999 9999" />
              </Section>
            </>
          )}

          <Section title={mode === "signup" ? "Conta" : "Entrar"}>
            <Field label="Email" type="email" value={email} onChange={setEmail} required />
            <Field label="Senha" type="password" value={password} onChange={setPassword} required minLength={6} />
          </Section>

          {mode === "signup" && (
            <>
              <Section title="Endereço de cobrança">
                <Field label="Endereço" value={addr} onChange={setAddr} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Cidade" value={city} onChange={setCity} />
                  <Field label="Estado (UF)" value={stateUf} onChange={setStateUf} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="CEP" value={zip} onChange={setZip} />
                  <Field label="País" value={country} onChange={setCountry} />
                </div>
              </Section>

              <p className="text-[11px] leading-relaxed text-muted-foreground px-1">
                Na próxima etapa você informará os dados do cartão em ambiente seguro do nosso provedor de pagamentos (Stripe).
                Nenhum dado de cartão é armazenado nos nossos servidores.
              </p>
            </>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-primary py-3 text-sm font-medium text-primary-foreground transition-transform hover:scale-[1.01] disabled:opacity-50"
          >
            {busy ? "..." : mode === "login" ? "Entrar" : "Continuar para pagamento"}
          </button>
          <button
            type="button"
            onClick={() => setMode(mode === "login" ? "signup" : "login")}
            className="w-full text-center text-sm text-muted-foreground hover:text-foreground"
          >
            {mode === "login" ? "Não tenho conta — cadastrar" : "Já tenho conta — entrar"}
          </button>
          {mode === "login" && (
            <div className="space-y-3">
              {!forgotEmailSent ? (
                <button
                  type="button"
                  onClick={onForgotPassword}
                  disabled={busy}
                  className="w-full text-center text-xs text-muted-foreground hover:text-foreground underline disabled:opacity-50"
                >
                  Esqueci minha senha
                </button>
              ) : (
                <div className="rounded-xl border border-border bg-card/40 p-4 text-center space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Email enviado para <strong>{email}</strong>. Verifique sua caixa de entrada e o spam.
                  </p>
                  <button
                    type="button"
                    onClick={sendResetEmail}
                    disabled={busy || resendCooldown > 0}
                    className="text-xs text-muted-foreground hover:text-foreground underline disabled:opacity-50"
                  >
                    {resendCooldown > 0
                      ? `Reenviar email (${resendCooldown}s)`
                      : "Não recebeu? Reenviar email"}
                  </button>
                </div>
              )}
            </div>
          )}
        </form>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4 rounded-2xl border border-border bg-card/40 p-5">
      <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">{title}</p>
      {children}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
  minLength,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  minLength?: number;
  placeholder?: string;
}) {
  return (
    <div>
      <label className="mb-2 block text-xs uppercase tracking-[0.2em] text-muted-foreground">{label}</label>
      <input
        type={type}
        required={required}
        minLength={minLength}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-border bg-input px-4 py-3 outline-none focus:border-primary"
      />
    </div>
  );
}
