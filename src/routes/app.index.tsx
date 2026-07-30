import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus, Folder, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useServerFn } from "@tanstack/react-start";
import { createEvent } from "@/lib/events.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/app/")({
  component: Dashboard,
});

type Event = { id: string; name: string; slug: string; status: string; created_at: string };


function Dashboard() {
  const { user } = useAuth();
  const createEventFn = useServerFn(createEvent);
  const [events, setEvents] = useState<Event[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from("events")
      .select("id, name, slug, status, created_at")
      .eq("photographer_id", user.id)
      .order("created_at", { ascending: false });
    if (error) return toast.error(error.message);
    setEvents(data || []);
  };

  useEffect(() => { load(); }, [user]);

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) return;
    setBusy(true);
    try {
      await createEventFn({ data: { name: name.trim() } });
      toast.success("Evento criado!");
      setName(""); setShowModal(false); load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar evento");
    } finally {
      setBusy(false);
    }
  };


  return (
    <main className="mx-auto max-w-6xl px-6 py-12">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="font-serif text-4xl">Seus eventos</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Crie um evento e compartilhe o link privado com seu cliente.
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground"
        >
          <Plus className="h-4 w-4" /> Novo evento
        </button>
      </div>

      {events.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-dashed border-border bg-card/40 py-20 text-center">
          <Folder className="mx-auto h-8 w-8 text-muted-foreground" strokeWidth={1.5} />
          <p className="mt-4 font-serif text-2xl">Nenhum evento ainda</p>
          <p className="mt-2 text-sm text-muted-foreground">Clique em "Novo evento" para começar.</p>
        </div>
      ) : (
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((ev) => (
            <Link
              key={ev.id}
              to="/app/$slug"
              params={{ slug: ev.slug }}
              className="group rounded-2xl border border-border bg-card p-6 transition-colors hover:border-primary"
            >
              <div className="flex items-start justify-between">
                <h3 className="font-serif text-2xl">{ev.name}</h3>
                <ExternalLink className="h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
              <p className="mt-3 text-xs uppercase tracking-[0.2em] text-primary">
                {ev.status === "previews" ? "Prévias" : ev.status === "selected" ? "Selecionadas" : "Entregue"}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                {new Date(ev.created_at).toLocaleDateString("pt-BR")}
              </p>
            </Link>
          ))}
        </div>
      )}

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
          onClick={() => setShowModal(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={onCreate}
            className="w-full max-w-md rounded-2xl border border-border bg-card p-8"
          >
            <h2 className="font-serif text-2xl">Novo evento</h2>
            <label className="mt-6 block text-xs uppercase tracking-[0.2em] text-muted-foreground">
              Nome
            </label>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Casamento Ana & João"
              className="mt-2 w-full rounded-lg border border-border bg-input px-4 py-3 outline-none focus:border-primary"
            />
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="flex-1 rounded-lg border border-border py-3 text-sm hover:bg-secondary"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-lg bg-primary py-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
              >
                Criar
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
