#!/bin/sh
# Backup diário: pg_dump comprimido em /backups, mantendo os 14 mais recentes.
# Conecta via PGHOST/PGUSER/PGPASSWORD/PGDATABASE definidos no compose.
set -eu
umask 077

DESTINO="/backups/financeiro-$(date +%Y%m%d).sql.gz"
# Sufixo .tmp não casa com o padrão da retenção; sobras de execuções mortas são sobrescritas.
SQL="$DESTINO.sql.tmp"
GZ="$DESTINO.tmp"

falhar() {
  rm -f "$SQL" "$GZ"
  echo "backup falhou: $1" >&2
  exit 1
}

# Sem pipefail no sh, então cada etapa é checada separadamente.
pg_dump -f "$SQL" || falhar "pg_dump retornou erro"
[ -s "$SQL" ] || falhar "dump vazio"
gzip -c "$SQL" > "$GZ" || falhar "gzip retornou erro"
[ -s "$GZ" ] || falhar "arquivo comprimido vazio"
rm -f "$SQL"
mv "$GZ" "$DESTINO"

# Os nomes têm data, então a ordem alfabética é a cronológica.
ls -1 /backups/financeiro-*.sql.gz | sort -r | tail -n +15 | xargs -r rm -f
echo "backup ok: $DESTINO"
