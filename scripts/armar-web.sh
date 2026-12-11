#!/usr/bin/env bash
# Prepara la carpeta "hosting" que se publica en https://nido-familia-app.web.app
set -euo pipefail
rm -rf hosting
cp -r dist hosting
# Sin conexión: lista de archivos que el móvil guarda al instalar y versión nueva del service worker
node -e "
const fs=require('fs'),crypto=require('crypto');
const files=fs.readdirSync('hosting/assets').filter(f=>!f.endsWith('.map')&&!/\.woff$/.test(f)).map(f=>'/assets/'+f);
fs.writeFileSync('hosting/precache.json',JSON.stringify(files));
const v=crypto.createHash('sha1').update(files.join('|')).digest('hex').slice(0,10);
const sw=fs.readFileSync('hosting/sw.js','utf8').replace(\"const VERSION = 'dev';\",\"const VERSION = '\"+v+\"';\");
fs.writeFileSync('hosting/sw.js',sw);console.log('sw',v,files.length,'archivos');
"
echo "Web lista en ./hosting"
