import { createFileRoute, Link } from "@tanstack/react-router";
import { Camera, CheckSquare, Download, Check } from "lucide-react";

export const Route = createFileRoute("/")({
  component: Index,
});

function Index() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Link to="/" className="flex items-center gap-3">
          <span className="inline-block h-5 w-5 rounded-full bg-primary" />
          <span className="font-serif text-2xl">Lente.Galeria</span>
        </Link>
        <nav className="flex items-center gap-2 sm:gap-4">
          <a
            href="#planos"
            className="rounded-full px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            Planos
          </a>
          <Link
            to="/auth"
            className="rounded-full border border-border px-5 py-2 text-sm transition-colors hover:bg-secondary"
          >
            Área do fotógrafo
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-3xl px-6 pt-16 pb-24 text-center">
        <p className="text-xs uppercase tracking-[0.35em] text-muted-foreground">
          Galerias privadas para fotógrafos
        </p>
        <h1 className="mt-6 font-serif text-5xl leading-[1.05] sm:text-6xl md:text-7xl">
          Da seleção do cliente
          <br />
          <em className="text-primary">à entrega final.</em>
        </h1>
        <p className="mx-auto mt-8 max-w-xl text-base text-muted-foreground sm:text-lg">
          Crie um evento, envie as prévias, receba a seleção do cliente, edite
          e entregue as fotos finais — tudo por um único link privado.
        </p>
        <div className="mt-10">
          <Link
            to="/auth"
            className="inline-flex items-center justify-center rounded-full bg-primary px-7 py-3 text-sm font-medium text-primary-foreground transition-transform hover:scale-[1.02]"
          >
            Começar agora
          </Link>
        </div>

        <section className="mt-20 grid gap-4 text-left sm:grid-cols-3">
          {[
            {
              Icon: Camera,
              title: "1. Crie o evento",
              desc: "Nomeie a pasta, envie sua logo e suba as prévias.",
            },
            {
              Icon: CheckSquare,
              title: "2. Cliente seleciona",
              desc: "Ele recebe um link privado e marca as favoritas.",
            },
            {
              Icon: Download,
              title: "3. Entrega final",
              desc: "Você sobe as editadas e ele baixa em um clique.",
            },
          ].map(({ Icon, title, desc }) => (
            <div
              key={title}
              className="rounded-2xl border border-border bg-card/60 p-6"
            >
              <Icon className="h-5 w-5 text-primary" strokeWidth={1.5} />
              <h3 className="mt-4 font-serif text-xl">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {desc}
              </p>
            </div>
          ))}
        </section>
      </main>


      {/*
        PLACEHOLDER: troque pelos depoimentos reais assim que tiver os
        primeiros fotógrafos usando a plataforma. Nomes/estúdios abaixo
        são fictícios — não representam clientes reais.
      */}
      <section className="border-t border-border bg-background px-6 py-20">
        <div className="mx-auto max-w-5xl text-center">
          <p className="text-xs uppercase tracking-[0.35em] text-muted-foreground">Depoimentos</p>
          <h2 className="mt-4 font-serif text-3xl sm:text-4xl">O que fotógrafos dizem</h2>
          <div className="mt-12 grid gap-6 text-left sm:grid-cols-3">
            {[
              {
                quote: "Substituí três ferramentas diferentes por um único link. O cliente nem percebe que mudou nada — só que ficou mais fácil.",
                name: "Nome do fotógrafo",
                studio: "Estúdio (exemplo)",
              },
              {
                quote: "A seleção de favoritas pelo cliente economiza horas de troca de mensagem por WhatsApp a cada casamento.",
                name: "Nome do fotógrafo",
                studio: "Estúdio (exemplo)",
              },
              {
                quote: "O backup automático no Drive me deixa despreocupado(a) em entregar as fotos direto pela galeria.",
                name: "Nome do fotógrafo",
                studio: "Estúdio (exemplo)",
              },
            ].map((t) => (
              <div key={t.name} className="rounded-2xl border border-border bg-card/60 p-6">
                <p className="text-sm leading-relaxed text-muted-foreground">"{t.quote}"</p>
                <p className="mt-4 font-serif text-base">{t.name}</p>
                <p className="text-xs text-muted-foreground">{t.studio}</p>
              </div>
            ))}
          </div>
        </div>
      </section>


      <section id="planos" className="border-t border-border bg-card/30 px-6 py-20 scroll-mt-20">
        <div className="mx-auto max-w-5xl text-center">
          <p className="text-xs uppercase tracking-[0.35em] text-muted-foreground">Planos</p>
          <h2 className="mt-4 font-serif text-4xl sm:text-5xl">Escolha o tamanho do seu estúdio</h2>
          <p className="mx-auto mt-4 max-w-xl text-sm text-muted-foreground">
            Cada plano define o limite de armazenamento por evento. Você pode mudar quando quiser.
          </p>

          <div className="mt-12 grid gap-6 text-left sm:grid-cols-2">
            {[
              {
                name: "Basic",
                price: "R$ 99",
                limit: "20 GB por evento",
                features: [
                  "Eventos ilimitados",
                  "Galeria privada por link",
                  "Seleção de favoritas pelo cliente",
                  "Backup no Google Drive",
                ],
                highlight: false,
              },
              {
                name: "Plus",
                price: "R$ 450",
                limit: "2 TB por evento",
                features: [
                  "Tudo do Basic",
                  "Espaço para casamentos completos",
                  "Ideal para entregas em alta resolução",
                  "Prioridade no suporte",
                ],
                highlight: true,
              },
            ].map((plan) => (
              <div
                key={plan.name}
                className={`relative rounded-2xl border p-8 ${
                  plan.highlight
                    ? "border-primary bg-card shadow-lg"
                    : "border-border bg-card/60"
                }`}
              >
                {plan.highlight && (
                  <span className="absolute -top-3 left-8 rounded-full bg-primary px-3 py-1 text-[10px] uppercase tracking-[0.2em] text-primary-foreground">
                    Recomendado
                  </span>
                )}
                <h3 className="font-serif text-3xl">{plan.name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{plan.limit}</p>
                <p className="mt-6 font-serif text-5xl">
                  {plan.price}
                  <span className="text-base text-muted-foreground">/mês</span>
                </p>
                <ul className="mt-6 space-y-3 text-sm">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to="/auth"
                  className={`mt-8 inline-flex w-full items-center justify-center rounded-full px-6 py-3 text-sm font-medium transition-transform hover:scale-[1.02] ${
                    plan.highlight
                      ? "bg-primary text-primary-foreground"
                      : "border border-border hover:bg-secondary"
                  }`}
                >
                  Começar com {plan.name}
                </Link>
              </div>
            ))}
          </div>

          <p className="mt-8 text-xs text-muted-foreground">
            Após o cadastro, o plano é ativado quando o administrador aprova sua conta.
          </p>
        </div>
      </section>

      <footer className="border-t border-border py-8 text-center text-sm text-muted-foreground">
        Lente.Galeria · Plataforma para fotógrafos
      </footer>
    </div>
  );
}
