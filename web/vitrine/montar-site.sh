#!/bin/bash
# Monta o site do treinamento (nexumrh/TREINAMENTO-DATACON): página do link, player e as vitrines de cada portal.
# uso: web/vitrine/montar-site.sh <saida absoluta> <pasta do datacon-caixa> [base, padrão /TREINAMENTO-DATACON/]
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"; WEB="$(cd "$AQUI/.." && pwd)"
SAIDA="$1"; CAIXA="$2"; BASE="${3:-/TREINAMENTO-DATACON/}"
SERVIDOR="${SERVIDOR_URL:-https://datacon.nexumrh1.workers.dev}"
BIN="$WEB/node_modules/.bin"
mkdir -p "$SAIDA/vitrine"
# 1) vitrines do sistema (uma por portal)
for p in vendedor gerente admin suporte master; do
  echo "vitrine $p"
  ( cd "$AQUI" && VITE_PORTAL=$p VITE_BASE="${BASE}vitrine/$p/" SAIDA="$SAIDA/vitrine/$p" "$BIN/vite" build --config "$AQUI/vite.config.mjs" --logLevel warn )
  cp "$AQUI/isolar.js" "$SAIDA/vitrine/$p/isolar.js"
  rm -f "$SAIDA/vitrine/$p/sw.js" "$SAIDA/vitrine/$p/404.html" "$SAIDA/vitrine/$p/"manifest*.webmanifest
done
# 2) vitrine do DATACON CAIXA (o index.html do caixa com o Firebase trocado pelos dados de exemplo)
echo "vitrine caixa"
mkdir -p "$SAIDA/vitrine/caixa"
"$BIN/esbuild" "$AQUI/caixa-fb.js" --bundle --format=esm --log-level=warning --outfile="$SAIDA/vitrine/caixa/fb.js"
cp "$AQUI/isolar.js" "$SAIDA/vitrine/caixa/isolar.js"
for f in icone.svg icone-192.png apple-touch-icon.png logo.png; do [ -f "$CAIXA/$f" ] && cp "$CAIXA/$f" "$SAIDA/vitrine/caixa/" || true; done
python3 - "$CAIXA/index.html" "$SAIDA/vitrine/caixa/index.html" <<'PY'
import re, sys
s = open(sys.argv[1], encoding='utf-8').read()
s = re.sub(r"https://www\.gstatic\.com/firebasejs/[0-9.]+/firebase-(app|auth|firestore|functions)\.js", "./fb.js", s)
s = s.replace('<head>', '<head>\n<script>window.__VIT_PORTAL__ = "caixa";</script><script src="./isolar.js"></script>', 1)
s = re.sub(r'<link rel="manifest"[^>]*>', '', s)
open(sys.argv[2], 'w', encoding='utf-8').write(s)
PY
# 3) player (para o caixa) e página do link com senha
echo "player e página"
"$BIN/esbuild" "$WEB/src/treinamento/global.ts" --bundle --format=iife --minify --target=es2020 --log-level=warning --outfile="$SAIDA/player.js"
"$BIN/esbuild" "$WEB/src/treinamento/link.ts" --bundle --format=iife --minify --target=es2020 --log-level=warning --define:__SERVIDOR__="\"$SERVIDOR\"" --outfile="$SAIDA/link.js"
cp "$AQUI/pagina.html" "$SAIDA/index.html"
touch "$SAIDA/.nojekyll"
echo "pronto: $SAIDA"
