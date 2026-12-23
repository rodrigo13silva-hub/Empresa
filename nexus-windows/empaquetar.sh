#!/bin/sh
# Arma el paquete para instalar en Windows, en partes de menos de 25 MB. Uso: ./empaquetar.sh carpeta-de-destino
set -e
cd "$(dirname "$0")"
destino=${1:?Falta la carpeta de destino}
rm -rf salida
dotnet publish App -c Release -o salida/programa
mkdir -p salida/instalador "$destino/instalador"
(cd salida/programa && zip -q -9 -r ../nexus.zip .)
sha256sum salida/nexus.zip | cut -d' ' -f1 > salida/instalador/huella.txt
sed -n 's|.*<Version>\(.*\)</Version>.*|\1|p' App/App.csproj > salida/instalador/version.txt
split -b 24000000 -d -a 3 --numeric-suffixes=1 salida/nexus.zip salida/instalador/nexus.zip.
rm -f "$destino"/instalador/nexus.zip.*
cp salida/instalador/* "$destino/instalador/"
cp "Instalar Nexus.cmd" "$destino/"
ls -l "$destino" "$destino/instalador"
