#!/usr/bin/env bash
# Corre todas las pruebas que no necesitan navegador, Android ni Windows de verdad.
# Uso: bash herramientas/probar-todo.sh        (desde cualquier carpeta)
# Lo que falte instalar (python3, dotnet) se salta y se avisa al final; no cuenta como falla.
set -u
export PYTHONDONTWRITEBYTECODE=1
cd "$(dirname "$0")/.."
fallas=() saltadas=()

paso() { echo; echo "== $1"; }

paso "Página y celular (node --test)"
if command -v node > /dev/null; then
  node --test herramientas/*/*.test.mjs 2>&1 | grep -E '^# (tests|pass|fail)|^not ok' || true
  node --test herramientas/*/*.test.mjs > /dev/null 2>&1 || fallas+=("node")
else saltadas+=("node"); fi

paso "Datos publicados (python unittest)"
if command -v python3 > /dev/null; then
  for d in herramientas/*/; do
    ls "$d"test_*.py > /dev/null 2>&1 || continue
    r=$(cd "$d" && python3 -m unittest -q 2>&1) || fallas+=("python ${d}")
    echo "${d}: $(echo "$r" | tail -1)"
  done
else saltadas+=("python3"); fi

paso "Nexus en el computador: frases y agentes (dotnet)"
if command -v dotnet > /dev/null; then
  salida=$(dotnet run --project nexus-windows/Pruebas 2>&1); echo "$salida" | grep -E 'MAL|espera|salió|bien$' | tail -20
  echo "$salida" | tail -1 | grep -qE '^([0-9]+) de \1 bien$' || fallas+=("dotnet Pruebas")
  dotnet build nexus-windows/App -p:EnableWindowsTargeting=true -v q -nologo 2>&1 | grep -E 'error' | head -5
  dotnet build nexus-windows/App -p:EnableWindowsTargeting=true -v q -nologo > /dev/null 2>&1 || fallas+=("dotnet App no compila")
else saltadas+=("dotnet (apt-get install dotnet-sdk-10.0)"); fi

paso "Versiones"
a=$(grep -oP 'versionCode \K\d+' nexus-android/app/build.gradle)
p=$(grep -oP 'APK = \{ version: \K\d+' docs/js/instalar.js)
c=$(grep -oP 'const int Actual = \K\d+' nexus-windows/App/Celular.cs)
echo "APK: Android $a, página $p, computador $c"
[ "$a" = "$p" ] && [ "$a" = "$c" ] || fallas+=("versión del APK distinta")
echo "Página: $(grep -oP "^const VERSION = \K.*" docs/sw.js)"

echo
[ ${#saltadas[@]} -gt 0 ] && echo "Saltadas: ${saltadas[*]}"
if [ ${#fallas[@]} -gt 0 ]; then echo "FALLAN: ${fallas[*]}"; exit 1; fi
echo "Todo bien."
