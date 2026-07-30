# Lente.Galeria

Galerias privadas para fotógrafos: criação de evento → seleção de favoritas
pelo cliente → entrega final, tudo por um único link privado.

Stack: **TanStack Start** (React 19 + Vite) rodando em **Cloudflare Workers**,
com **Supabase** (banco + auth + storage) e **Stripe** (assinaturas).

---

## ✅ Saída completa da infraestrutura da Lovable

Este projeto foi criado no Lovable, mas as dependências de runtime deles
já foram removidas do código:

- `src/lib/stripe.server.ts` agora chama `api.stripe.com` diretamente
  (SDK oficial da Stripe), sem passar pelo gateway
  `connector-gateway.lovable.dev` nem precisar de `LOVABLE_API_KEY`.
- O wrapper de autenticação `@lovable.dev/cloud-auth-js` foi removido
  (estava importado mas nunca era chamado — o login já usava
  `supabase.auth` diretamente).
- `vite.config.ts` foi reescrito para não depender do pacote de
  conveniência `@lovable.dev/vite-tanstack-config` (que só empacotava
  plugins padrão de Vite/TanStack/Cloudflare — não exigia conta nem
  chave da Lovable, mas foi trocado por configuração explícita mesmo
  assim). **Esse arquivo não foi testado com `npm run dev`/`npm run
  build` no ambiente onde foi gerado — rode os dois localmente antes de
  publicar.**
- Removida a imagem de preview (`og:image`/`twitter:image`) que apontava
  para um bucket da Lovable, e a menção `@Lovable` no `twitter:site`.
- Pasta `.lovable/` (metadados internos do editor) removida.

Checklist para ficar 100% independente:

1. **Rode `npm install` e depois `npm run dev` localmente** — o
   `package-lock.json`/`bun.lock` ainda listam os pacotes da Lovable
   removidos do `package.json`; rodar `npm install` regenera o lockfile
   corretamente.
2. **Troque as chaves da Stripe** — se `STRIPE_SANDBOX_API_KEY` /
   `STRIPE_LIVE_API_KEY` hoje contêm "chaves de conexão" emitidas pelo
   conector da Lovable (e não chaves `sk_test_`/`sk_live_` reais da sua
   conta Stripe), gere as suas em
   [dashboard.stripe.com/apikeys](https://dashboard.stripe.com/apikeys)
   e configure os dois preços recorrentes com `lookup_key`
   `basic_monthly` e `plus_monthly` na sua própria conta.
3. **Confirme se o Supabase é seu ou gerenciado pela Lovable** — se o
   projeto foi criado como "Lovable Cloud" (Supabase gerenciado por
   eles), você vai precisar migrar para um projeto Supabase na sua
   própria conta (Supabase tem exportação de schema/dados). Isso não dá
   pra fazer só editando código — é uma ação no painel do Supabase/
   Lovable. Me avise se quiser ajuda com o roteiro dessa migração.
4. Suba uma imagem própria de preview social e reative os metas
   `og:image`/`twitter:image` em `src/routes/__root.tsx` (deixei
   comentado onde adicionar).

---

## Requisitos

- Node.js 20+
- Conta no [Supabase](https://supabase.com) (banco já usado pelo projeto)
- Conta na [Stripe](https://stripe.com) com dois preços recorrentes
  configurados com **lookup_key** `basic_monthly` e `plus_monthly`
- Conta na [Cloudflare](https://dash.cloudflare.com) (Workers)
- Client ID/Secret de OAuth do Google Cloud Console (para a integração
  com Google Drive)

## Rodando localmente

```bash
npm install
cp .env.example .env   # preencha com suas chaves reais
npm run dev
```

## Variáveis de ambiente

Veja `.env.example` para a lista completa dos nomes esperados. Resumo:

| Variável | Onde usar | Pode expor no client? |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Supabase | Sim (protegido por RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase (admin) | **Não** |
| `VITE_PAYMENTS_CLIENT_TOKEN` | Stripe checkout | Sim (chave publicável) |
| `STRIPE_SANDBOX_API_KEY` / `STRIPE_LIVE_API_KEY` | Stripe | **Não** |
| `PAYMENTS_SANDBOX_WEBHOOK_SECRET` / `PAYMENTS_LIVE_WEBHOOK_SECRET` | Webhook Stripe | **Não** |
| `GOOGLE_DRIVE_CLIENT_ID` / `GOOGLE_DRIVE_CLIENT_SECRET` | OAuth Google Drive | **Não** |

Nunca faça commit de um arquivo `.env` com valores reais — o `.gitignore`
já bloqueia isso, mas vale checar antes do primeiro push.

## Banco de dados (Supabase)

As migrations ficam em `supabase/migrations/`. Aplique na ordem, seja pelo
painel do Supabase (SQL Editor, colando cada arquivo em ordem cronológica)
ou pela CLI:

```bash
supabase link --project-ref <seu-project-ref>
supabase db push
```

## Deploy via GitHub + Cloudflare Workers

1. Suba este código para um repositório no GitHub.
2. No painel da Cloudflare: **Workers & Pages → Create → Connect to Git**
   e selecione o repositório.
3. Build command: `npm run build`
   Deploy command: `npx wrangler deploy`
4. Em **Settings → Variables and Secrets**, cadastre cada variável listada
   acima (como *Secret*, não como *plaintext variable*, para as chaves
   sensíveis).
5. Configure o webhook da Stripe apontando para
   `https://<seu-dominio>/api/public/payments/webhook?env=live`
   (e outro para `?env=sandbox` se for testar em modo teste).
6. Todo push na branch principal builda e publica automaticamente.

Também incluí um workflow pronto em
`.github/workflows/deploy.yml` como alternativa ao deploy automático da
própria Cloudflare — use um dos dois, não os dois ao mesmo tempo (evita
deploys duplicados).

## Estrutura do projeto

```
src/
  routes/       páginas (landing, auth, painel do fotógrafo, admin, galeria pública)
  lib/          lógica de servidor (Server Functions): eventos, fotos, drive, admin, stripe
  components/   componentes React reutilizáveis
  integrations/ clientes Supabase (browser e servidor)
supabase/
  migrations/   histórico do schema do banco (RLS, triggers, etc.)
```
