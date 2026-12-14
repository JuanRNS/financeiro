# VPS e Cloudflare Tunnel

O workflow `.github/workflows/ci-images.yml` executa os testes com PostgreSQL em cada PR e push na `main`. Depois dos testes, constrói as imagens `ghcr.io/juanrns/financeiro-api` e `ghcr.io/juanrns/financeiro-web`. Em PR, apenas constrói; em push na `main` ou execução manual, publica as tags `latest` e `sha-<commit>`.

## Estado encontrado na VPS (`ssh mac`, 13/12/2026)

- Ubuntu 26.04.1, com Docker instalado.
- A porta `127.0.0.1:3100` está ocupada por `whatsapp-history-api`. A porta 3200 estava livre.
- Não há instalação do binário ou serviço `cloudflared` no host. O contêiner antigo `igd-cloudflared`, do projeto `back-geral`, foi removido a pedido do proprietário. Há um novo contêiner `cloudflared` em execução na rede Docker `igd-network`; seus logs mostram conectividade com a Cloudflare.

## Preparar a implantação

Use `docker-compose.vps.yml` na raiz do projeto. Crie o `.env` na VPS com as variáveis de `.env.example` e configure também:

```dotenv
POSTGRES_PASSWORD=<senha-longa-aleatoria>
DATABASE_URL=postgresql://financeiro:<senha-percent-encoded>@db:5432/financeiro
IMAGE_TAG=latest
```

`API_STATIC_KEY`, `SESSION_SECRET` e `BOOTSTRAP_TOKEN` devem ser valores aleatórios independentes. Guarde `SESSION_SECRET` junto aos backups, pois ela também protege o segredo TOTP no banco. Para uma imagem imutável, use `IMAGE_TAG=sha-<commit>`.

```bash
docker compose -f docker-compose.vps.yml pull
docker compose -f docker-compose.vps.yml up -d
```

O Compose expõe somente a web em `127.0.0.1:3200` para diagnóstico local e a conecta também à rede externa `igd-network`. O túnel já tem a rota `financeiro.juanrnsdev.com.br` → `http://financeiro-web:3000`. O Compose permite esse host e o acesso local em `WEB_HOSTS_PERMITIDOS`. API e PostgreSQL ficam somente na rede interna do Compose. Depois do primeiro cadastro via `/api/auth/bootstrap`, remova `BOOTSTRAP_TOKEN` do `.env` e reinicie a API.

Se os pacotes GHCR forem privados, a VPS precisará fazer `docker login ghcr.io` com credencial de leitura de pacotes antes de `pull`. A publicação pelo workflow usa `GITHUB_TOKEN` com permissão `packages: write`.
