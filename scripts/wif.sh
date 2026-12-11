#!/usr/bin/env bash
# Permiso para que GitHub Actions publique Nido en Firebase sin claves (Workload Identity Federation).
# Se ejecuta UNA vez en Cloud Shell:  bash scripts/wif.sh
# Solo toca el proyecto nido-familia-app y solo deja entrar al repositorio juegosmaestrooficial-svg/Nido-Familia.
set -u
PROYECTO=nido-familia-app
REPO=juegosmaestrooficial-svg/Nido-Familia
CUENTA=github-nido@$PROYECTO.iam.gserviceaccount.com
gcloud config set project $PROYECTO >/dev/null
NUMERO=$(gcloud projects describe $PROYECTO --format='value(projectNumber)')
echo "== Proyecto $PROYECTO ($NUMERO)"

echo "== Activando APIs"
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com cloudresourcemanager.googleapis.com \
  firebase.googleapis.com firebasehosting.googleapis.com firestore.googleapis.com firebaserules.googleapis.com \
  serviceusage.googleapis.com iam.googleapis.com --project=$PROYECTO

echo "== Cuenta de servicio"
gcloud iam service-accounts describe $CUENTA --project=$PROYECTO >/dev/null 2>&1 || \
  gcloud iam service-accounts create github-nido --display-name="GitHub Nido" --project=$PROYECTO
sleep 5

echo "== Permisos (solo publicar web, reglas, índices y leer/escribir datos para los avisos)"
for ROL in roles/firebasehosting.admin roles/firebaserules.admin roles/datastore.user roles/datastore.indexAdmin roles/serviceusage.serviceUsageConsumer roles/firebase.viewer; do
  gcloud projects add-iam-policy-binding $PROYECTO --member="serviceAccount:$CUENTA" --role="$ROL" --condition=None --quiet >/dev/null && echo "  OK $ROL"
done

echo "== Workload Identity"
gcloud iam workload-identity-pools describe github --location=global --project=$PROYECTO >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create github --location=global --display-name="GitHub" --project=$PROYECTO
gcloud iam workload-identity-pools providers describe github --location=global --workload-identity-pool=github --project=$PROYECTO >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc github --location=global --workload-identity-pool=github --project=$PROYECTO \
    --display-name="GitHub" --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
    --attribute-condition="assertion.repository=='$REPO'"
gcloud iam service-accounts add-iam-policy-binding $CUENTA --project=$PROYECTO --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUMERO/locations/global/workloadIdentityPools/github/attribute.repository/$REPO" >/dev/null && echo "  OK acceso solo para $REPO"

echo
echo "LISTO. WIF_PROVIDER: projects/$NUMERO/locations/global/workloadIdentityPools/github/providers/github"
