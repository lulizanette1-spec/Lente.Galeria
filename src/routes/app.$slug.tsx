import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Upload, Copy, Heart, Trash2, FolderDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useServerFn } from "@tanstack/react-start";
import { backupPhotoToDrive, importDriveFolder } from "@/lib/drive.functions";
import { PLAN_LIMITS, formatBytes, type PlanTier } from "@/lib/plans";
import { toast } from "sonner";

export const Route = createFileRoute("/app/$slug")({
  component: EventDetail,
});

type EventRow = { id: string; name: string; slug: string; status: string; photographer_id: string };
type Photo = { id: string; storage_path: string; type: string; original_name: string | null; size_bytes: number };

function EventDetail() {
  const { slug } = Route.useParams();
  const { user } = useAuth();
  const backup = useServerFn(backupPhotoToDrive);
  const importFolder = useServerFn(importDriveFolder);
  const [event, setEvent] = useState<EventRow | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [plan, setPlan] = useState<PlanTier>("basic");
  const [tab, setTab] = useState<"preview" | "final">("preview");
  const [uploading, setUploading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    const { data: ev } = await supabase.from("events").select("*").eq("slug", slug).single();
    if (!ev) return;
    setEvent(ev as EventRow);
    const { data: prof } = await supabase
      .from("profiles").select("plan").eq("user_id", (ev as EventRow).photographer_id).maybeSingle();
    setPlan(((prof?.plan as PlanTier) || "basic"));
    const { data: ph } = await supabase
      .from("photos").select("*").eq("event_id", ev.id).order("position");
    const photoList = (ph as Photo[]) || [];
    setPhotos(photoList);
    // Gera URLs assinadas para todas as fotos (bucket privado)
    if (photoList.length > 0) {
      const { data: signed } = await supabase.storage
        .from("photos")
        .createSignedUrls(photoList.map((p) => p.storage_path), 60 * 60);
      const map: Record<string, string> = {};
      (signed || []).forEach((s, i) => {
        if (s.signedUrl) map[photoList[i].storage_path] = s.signedUrl;
      });
      setUrls(map);
    } else {
      setUrls({});
    }
    const { data: sel } = await supabase
      .from("selections").select("photo_id").eq("event_id", ev.id);
    setSelectedIds(new Set((sel || []).map((s: any) => s.photo_id)));
  };

  useEffect(() => { load(); }, [slug]);

  const usedBytes = photos.reduce((s, p) => s + (p.size_bytes || 0), 0);
  const limitBytes = PLAN_LIMITS[plan].bytes;
  const remaining = limitBytes - usedBytes;

  const onUpload = async (files: FileList | null) => {
    if (!files || !event || !user) return;
    const incoming = Array.from(files).reduce((s, f) => s + f.size, 0);
    if (incoming > remaining) {
      toast.error(
        `Limite do plano ${PLAN_LIMITS[plan].label} atingido. Disponível: ${formatBytes(Math.max(0, remaining))}. Necessário: ${formatBytes(incoming)}.`
      );
      return;
    }
    setUploading(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const ext = file.name.split(".").pop();
        const path = `${user.id}/${event.id}/${tab}/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabase.storage.from("photos").upload(path, file);
        if (upErr) throw upErr;
        const { data: inserted, error: insErr } = await supabase.from("photos").insert({
          event_id: event.id,
          storage_path: path,
          type: tab,
          original_name: file.name,
          size_bytes: file.size,
          position: photos.length + i,
        }).select("id").single();
        if (insErr) throw insErr;
        // Best-effort backup to Drive (non-blocking)
        if (inserted) {
          backup({ data: { photoId: inserted.id } }).catch((e) => {
            console.warn("Drive backup failed:", e);
          });
        }
      }
      toast.success("Fotos enviadas");
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro no upload");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const onImportFromDrive = async () => {
    if (!event) return;
    if (remaining <= 0) {
      toast.error(`Limite do plano ${PLAN_LIMITS[plan].label} atingido. Não é possível importar.`);
      return;
    }
    const folderUrl = window.prompt(
      "Cole o link da pasta do Google Drive\n(ex: https://drive.google.com/drive/folders/...)"
    );
    if (!folderUrl) return;
    setImporting(true);
    try {
      const res = await importFolder({ data: { eventId: event.id, folderUrl, type: tab } });
      toast.success(`${res.imported} foto(s) importada(s)${res.skipped ? `, ${res.skipped} ignorada(s)` : ""}`);
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao importar");
    } finally {
      setImporting(false);
    }
  };

  const onDelete = async (p: Photo) => {
    if (!confirm("Excluir esta foto?")) return;
    await supabase.storage.from("photos").remove([p.storage_path]);
    await supabase.from("photos").delete().eq("id", p.id);
    load();
  };

  const copyLink = () => {
    const url = `${window.location.origin}/g/${slug}`;
    navigator.clipboard.writeText(url);
    toast.success("Link copiado!");
  };

  const updateStatus = async (status: string) => {
    if (!event) return;
    await supabase.from("events").update({ status }).eq("id", event.id);
    setEvent({ ...event, status });
    toast.success("Status atualizado");
  };

  const visible = photos.filter((p) => p.type === tab);
  const selectedCount = visible.filter((p) => selectedIds.has(p.id)).length;

  if (!event) {
    return <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground">Carregando…</div>;
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <Link to="/app" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Eventos
      </Link>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl">{event.name}</h1>
          <p className="mt-2 text-xs uppercase tracking-[0.2em] text-primary">
            {event.status === "previews" ? "Prévias" : event.status === "selected" ? "Selecionadas" : "Entregue"}
          </p>
        </div>
        <button
          onClick={copyLink}
          className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm hover:bg-secondary"
        >
          <Copy className="h-4 w-4" /> Copiar link do cliente
        </button>
      </div>

      <div className="mt-6 rounded-2xl border border-border bg-card/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground">
            Plano <span className="font-medium text-foreground">{PLAN_LIMITS[plan].label}</span> · {formatBytes(usedBytes)} de {formatBytes(limitBytes)} usados neste evento
          </span>
          {remaining <= 0 && (
            <span className="font-medium text-destructive">Limite atingido — upgrade para Plus</span>
          )}
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className={`h-full transition-all ${remaining <= 0 ? "bg-destructive" : "bg-primary"}`}
            style={{ width: `${Math.min(100, (usedBytes / limitBytes) * 100)}%` }}
          />
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-2 border-b border-border">
        {(["preview", "final"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-4 py-3 text-sm transition-colors ${
              tab === t ? "border-primary text-foreground" : "border-transparent text-muted-foreground"
            }`}
          >
            {t === "preview" ? "Prévias" : "Finais"} ({photos.filter((p) => p.type === t).length})
          </button>
        ))}
        <div className="ml-auto flex items-center gap-3 py-2 text-xs text-muted-foreground">
          {tab === "preview" && <span>{selectedCount} favoritadas pelo cliente</span>}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <input
          ref={fileRef}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          onChange={(e) => onUpload(e.target.files)}
        />
        <button
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          <Upload className="h-4 w-4" /> {uploading ? "Enviando…" : `Enviar ${tab === "preview" ? "prévias" : "finais"}`}
        </button>
        <button
          onClick={onImportFromDrive}
          disabled={importing}
          className="inline-flex items-center gap-2 rounded-lg border border-border px-5 py-2.5 text-sm hover:bg-secondary disabled:opacity-50"
        >
          <FolderDown className="h-4 w-4" /> {importing ? "Importando…" : "Importar do Drive"}
        </button>
        {tab === "preview" && event.status === "previews" && (
          <button
            onClick={() => updateStatus("selected")}
            className="rounded-lg border border-border px-5 py-2.5 text-sm hover:bg-secondary"
          >
            Marcar seleção como recebida
          </button>
        )}
        {tab === "final" && (
          <button
            onClick={() => updateStatus("delivered")}
            className="rounded-lg border border-border px-5 py-2.5 text-sm hover:bg-secondary"
          >
            Marcar como entregue
          </button>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-dashed border-border bg-card/40 py-20 text-center text-muted-foreground">
          Nenhuma foto ainda. Envie acima.
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {visible.map((p) => (
            <div key={p.id} className="group relative aspect-square overflow-hidden rounded-lg border border-border bg-secondary">
              <img src={urls[p.storage_path] || ""} alt="" className="h-full w-full object-cover" loading="lazy" />
              {tab === "preview" && selectedIds.has(p.id) && (
                <div className="absolute left-2 top-2 rounded-full bg-primary p-1.5">
                  <Heart className="h-3 w-3 fill-current text-primary-foreground" />
                </div>
              )}
              <button
                onClick={() => onDelete(p)}
                className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 opacity-0 transition-opacity hover:bg-destructive group-hover:opacity-100"
                title="Excluir"
              >
                <Trash2 className="h-3 w-3 text-white" />
              </button>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
