import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Heart, Download, Check } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { getGalleryBySlug, toggleSelection } from "@/lib/gallery.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/g/$slug")({
  component: ClientGallery,
});

type EventRow = { id: string; name: string; slug: string; status: string; photographer_id: string };
type PhotoView = { id: string; type: string; url: string };

function getSessionToken(): string {
  const key = "lg_session_token";
  let t = localStorage.getItem(key);
  if (!t) {
    t = crypto.randomUUID() + "-" + crypto.randomUUID();
    localStorage.setItem(key, t);
  }
  return t;
}

function ClientGallery() {
  const { slug } = Route.useParams();
  const fetchGallery = useServerFn(getGalleryBySlug);
  const toggleFn = useServerFn(toggleSelection);
  const [event, setEvent] = useState<EventRow | null>(null);
  const [studio, setStudio] = useState<string>("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PhotoView[]>([]);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [lightbox, setLightbox] = useState<number | null>(null);

  const load = async () => {
    const res = await fetchGallery({ data: { slug } });
    if (!res.event) return;
    setEvent(res.event as EventRow);
    setStudio(res.studio);
    setLogoUrl(res.logoUrl);
    setPhotos(res.photos);
    setFavorites(new Set(res.selectedIds));
  };

  useEffect(() => { load(); }, [slug]);

  const toggleFav = async (photoId: string) => {
    if (!event) return;
    const token = getSessionToken();
    const isFav = favorites.has(photoId);
    const next = new Set(favorites);
    if (isFav) next.delete(photoId); else next.add(photoId);
    setFavorites(next);
    try {
      await toggleFn({ data: { slug, photoId, sessionToken: token, action: isFav ? "remove" : "add" } });
    } catch (e) {
      // rollback
      const rb = new Set(favorites);
      setFavorites(rb);
      toast.error(e instanceof Error ? e.message : "Erro ao favoritar");
    }
  };

  if (!event) {
    return <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">Carregando…</div>;
  }

  const previews = photos.filter((p) => p.type === "preview");
  const finals = photos.filter((p) => p.type === "final");
  const showingFinal = event.status === "delivered" && finals.length > 0;
  const gallery = showingFinal ? finals : previews;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/30">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-6 py-8">
          <div className="flex items-center gap-5">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={studio || "Logo"}
                className="h-20 w-20 rounded-full object-cover ring-2 ring-primary/30"
              />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-secondary text-2xl font-serif text-primary ring-2 ring-primary/30">
                {(studio || "L")[0].toUpperCase()}
              </div>
            )}
            <div>
              <p className="text-xs uppercase tracking-[0.25em] text-primary">{studio || "Lente.Galeria"}</p>
              <h1 className="mt-1 font-serif text-3xl">{event.name}</h1>
            </div>
          </div>
          {showingFinal ? (
            <span className="rounded-full bg-primary/20 px-3 py-1 text-xs uppercase tracking-[0.15em] text-primary">
              Entrega final
            </span>
          ) : (
            <span className="text-sm text-muted-foreground">{favorites.size} favoritadas</span>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        {!showingFinal && (
          <div className="mb-8 rounded-2xl border border-border bg-card/50 p-5 text-sm text-muted-foreground">
            <p className="font-serif text-lg text-foreground">Selecione suas favoritas</p>
            <p className="mt-1">Toque no coração em cada foto. Você pode marcar e desmarcar à vontade.</p>
          </div>
        )}

        {gallery.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/40 py-20 text-center text-muted-foreground">
            Aguardando o fotógrafo enviar as fotos.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {gallery.map((p, i) => (
              <div key={p.id} className="group relative aspect-square overflow-hidden rounded-lg bg-secondary">
                <img
                  src={p.url}
                  alt=""
                  className="h-full w-full cursor-zoom-in object-cover"
                  loading="lazy"
                  onClick={() => setLightbox(i)}
                />
                {!showingFinal ? (
                  <button
                    onClick={(e) => { e.stopPropagation(); toggleFav(p.id); }}
                    className={`absolute right-2 top-2 rounded-full p-2 transition-all ${
                      favorites.has(p.id)
                        ? "bg-primary text-primary-foreground"
                        : "bg-black/50 text-white opacity-0 group-hover:opacity-100"
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${favorites.has(p.id) ? "fill-current" : ""}`} />
                  </button>
                ) : (
                  <a
                    href={p.url}
                    download
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-2 top-2 rounded-full bg-black/50 p-2 text-white opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    <Download className="h-4 w-4" />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      {lightbox !== null && gallery[lightbox] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-4"
          onClick={() => setLightbox(null)}
        >
          <img
            src={gallery[lightbox].url}
            alt=""
            className="max-h-full max-w-full object-contain"
          />
          {!showingFinal && (
            <button
              onClick={(e) => { e.stopPropagation(); toggleFav(gallery[lightbox].id); }}
              className={`absolute bottom-8 left-1/2 -translate-x-1/2 inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-medium ${
                favorites.has(gallery[lightbox].id)
                  ? "bg-primary text-primary-foreground"
                  : "bg-white/10 text-white backdrop-blur"
              }`}
            >
              {favorites.has(gallery[lightbox].id) ? <><Check className="h-4 w-4" /> Favoritada</> : <><Heart className="h-4 w-4" /> Favoritar</>}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
