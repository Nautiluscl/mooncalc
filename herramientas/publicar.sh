#!/bin/sh
# Publica la rama main en el repositorio de la página, en un solo commit y con
# las fotos reducidas de cielo-web/ como cielo/. Uso: publicar.sh "mensaje"
set -eu
cd "$(dirname "$0")/.."
URL=https://github.com/Nautiluscl/mooncalc.git
[ -n "${1:-}" ] || { echo "Falta el mensaje del commit"; exit 2; }
[ -z "$(git status --porcelain)" ] || { echo "Hay cambios sin guardar en un commit"; exit 1; }
[ -s cielo-web/indice.json ] || { echo "Falta cielo-web/: python3 herramientas/cielo.py --web"; exit 1; }
npm test >/dev/null || { echo "Fallan las pruebas"; exit 1; }

git fetch -q "$URL" main
base=$(git rev-parse FETCH_HEAD)
# Índice aparte: no toca los archivos ni la rama de trabajo.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GIT_INDEX_FILE="$tmp/indice"
git read-tree main
agregar() { printf '100644 %s 0\t%s\n' "$(git hash-object -w --stdin)" "$1" | git update-index --index-info; }
git show main:.gitignore | grep -v '^cielo/$' | agregar .gitignore
agregar .nojekyll </dev/null
find cielo-web -type f | sort > "$tmp/fotos"
git hash-object -w --no-filters --stdin-paths < "$tmp/fotos" | paste -d' ' - "$tmp/fotos" |
  sed -E 's|^([0-9a-f]+) cielo-web/(.*)$|100644 \1 0\tcielo/\2|' | git update-index --index-info
arbol=$(git write-tree)
[ "$arbol" != "$(git rev-parse "$base^{tree}")" ] || { echo "La página ya está al día"; exit 0; }
nuevo=$(printf '%s\n' "$1" | git commit-tree "$arbol" -p "$base")
[ -z "${ENSAYO:-}" ] || { echo "$nuevo"; exit 0; }
git push "$URL" "$nuevo:refs/heads/main"
