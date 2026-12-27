#!/usr/bin/env bash
# Lo lanza GitHub (workflow «Probar rama») dentro del simulador de Firebase:
#   firebase emulators:exec --only firestore,auth --project demo-nido "bash pruebas/ci.sh"
# Nunca toca el proyecto real ni publica nada.
set -u
fallo=0
echo "::group::1) Reglas de seguridad"
node pruebas/reglas.mjs || fallo=1
echo "::endgroup::"
echo "::group::2) Envío de avisos"
node pruebas/avisos-emu.mjs || fallo=1
echo "::endgroup::"
echo "::group::3) App en pantalla con varias personas (Firebase de verdad, en el simulador)"
python3 pruebas/spa.py & WEB_PID=$!
sleep 1
BACKEND=emulador CAPTURAS=capturas python3 pruebas/completo.py || fallo=1
kill $WEB_PID
echo "::endgroup::"
exit $fallo
