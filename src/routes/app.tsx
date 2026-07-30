import { createFileRoute, Link, useNavigate, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Upload, Cloud, CloudOff, ShieldCheck, CreditCard } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { getDriveAuthUrl, exchangeDriveCode, disconnectDrive } from "@/lib/drive.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/app")({
  component: AppLayout,
});

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const logoUrl = (path: string) => `${SUPABASE_URL}/storage/v1/object/public/logos/${path}`;

function AppLayout() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const location = useRouterState({ select: (s) => s.location });
  const [profile, setProfile] = useState<{
    studio_name: string | null; logo_url: string | null; approval_status: string;
  } | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [driveConnected, setDriveConnected] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const logoInput = useRef<HTMLInputElement>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const fetchAuthUrl = useServerFn(getDriveAuthUrl);
  const exchangeCode = useServerFn(exchangeDriveCode);
  const disconnect = useServerFn(disconnectDrive);

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/auth" });
  }, [user, loading, navigate]);

  const loadProfile = async () => {
    if (!user) return;
    const [{ data: p }, { data: r }, { data: t }] = await Promise.all([
      supabase.from("profiles").select("studio_name, logo_url, approval_status").eq("user_id", user.id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle(),
      supabase.from("drive_tokens").select("user_id").eq("user_id", user.id).maybeSingle(),
    ]);
    setProfile(p as never);
    setIsAdmin(!!r);
    setDriveConnected(!!t);
    setLoadingProfile(false);
  };

  useEffect(() => { loadProfile(); }, [user]);

  // Handle Drive OAuth callback (?drive_code=...&drive_state=...)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const code = params.get("drive_code");
    const state = params.get("drive_state");
    const error = params.get("drive_error");
    if (error) {
      toast.error(`Drive: ${error}`);
      navigate({ to: "/app", replace: true });
      return;
    }
    if (code && state && user) {
      (async () => {
        try {
          await exchangeCode({ data: { code, state, origin: window.location.origin } });
          toast.success("Google Drive conectado!");
          loadProfile();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Falha ao conectar Drive");
        } finally {
          navigate({ to: "/app", replace: true });
        }
      })();
    }
  }, [location.search, user]);

  const onConnectDrive = async () => {
    const { url } = await fetchAuthUrl({ data: { origin: window.location.origin } });
    window.location.href = url;
  };

  const onDisconnectDrive = async () => {
    if (!confirm("Desconectar o Google Drive?")) return;
    await disconnect({});
    setDriveConnected(false);
    toast.success("Drive desconectado");
  };

  const onLogoUpload = async (file: File | undefined) => {
    if (!file || !user) return;
    setUploadingLogo(true);
    try {
      const ext = file.name.split(".").pop();
      const path = `${user.id}/logo.${ext}`;
      const { error: upErr } = await supabase.storage.from("logos").upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { error: updErr } = await supabase.from("profiles").update({ logo_url: path }).eq("user_id", user.id);
      if (updErr) throw updErr;
      toast.success("Logo atualizada");
      loadProfile();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro no upload");
    } finally {
      setUploadingLogo(false);
    }
  };

  if (loading || !user || loadingProfile) {
    return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Carregando…</div>;
  }

  // Approval gate
  if (profile && profile.approval_status !== "approved") {
    const pending = profile.approval_status === "pending";
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="max-w-md text-center">
          <h1 className="font-serif text-4xl">
            {pending ? "Cadastro em análise" : "Conta bloqueada"}
          </h1>
          <p className="mt-4 text-muted-foreground">
            {pending
              ? "Sua conta foi criada e está aguardando aprovação do administrador. Você receberá acesso assim que for liberado."
              : "Sua conta está bloqueada. Entre em contato com o administrador."}
          </p>
          <button
            onClick={async () => { await supabase.auth.signOut(); navigate({ to: "/" }); }}
            className="mt-8 rounded-lg border border-border px-5 py-2.5 text-sm hover:bg-secondary"
          >
            Sair
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Logo banner */}
      <div className="border-b border-border bg-card/30">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8">
          <Link to="/app" className="flex items-center gap-5">
            {profile?.logo_url ? (
              <img
                src={logoUrl(profile.logo_url)}
                alt={profile.studio_name || "Logo"}
                className="h-16 w-16 rounded-full object-cover ring-2 ring-primary/30 sm:h-20 sm:w-20"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-2xl font-serif text-primary ring-2 ring-primary/30 sm:h-20 sm:w-20">
                {(profile?.studio_name || "L")[0].toUpperCase()}
              </div>
            )}
            <div>
              <p className="text-xs uppercase tracking-[0.25em] text-primary">Estúdio</p>
              <p className="font-serif text-2xl sm:text-3xl">{profile?.studio_name || "Lente.Galeria"}</p>
            </div>
          </Link>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {isAdmin && (
              <Link to="/admin" className="inline-flex items-center gap-2 rounded-full bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:opacity-90">
                <ShieldCheck className="h-3 w-3" /> Admin
              </Link>
            )}
            <input
              ref={logoInput} type="file" accept="image/*" className="hidden"
              onChange={(e) => onLogoUpload(e.target.files?.[0])}
            />
            <button
              onClick={() => logoInput.current?.click()}
              disabled={uploadingLogo}
              className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-2 text-xs hover:bg-secondary disabled:opacity-50"
              title="Trocar logo"
            >
              <Upload className="h-3 w-3" /> {uploadingLogo ? "Enviando…" : "Logo"}
            </button>
            {driveConnected ? (
              <button
                onClick={onDisconnectDrive}
                className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-primary"
                title="Desconectar Drive"
              >
                <Cloud className="h-3 w-3" /> Drive ativo
              </button>
            ) : (
              <button
                onClick={onConnectDrive}
                className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-2 text-xs hover:bg-secondary"
              >
                <CloudOff className="h-3 w-3" /> Conectar Drive
              </button>
            )}
            {!isAdmin && (
              <Link
                to="/app/plano"
                className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-2 text-xs hover:bg-secondary"
                title="Ver plano e assinatura"
              >
                <CreditCard className="h-3 w-3" /> Assinatura
              </Link>
            )}

            <button
              onClick={async () => { await supabase.auth.signOut(); navigate({ to: "/" }); }}
              className="ml-auto text-xs text-muted-foreground hover:text-foreground"
            >
              Sair
            </button>
          </div>
        </div>
      </div>
      <Outlet />
    </div>
  );
}
