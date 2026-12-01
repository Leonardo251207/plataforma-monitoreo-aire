#!/usr/bin/env bash
# ============================================================================
# Despliegue del motor de cálculo 3D / IDW / Kriging en AWS EC2 — T18 (Ian)
# Contenedores: calc-engine (FastAPI + numpy/scipy/shapely) + Caddy (HTTPS
# automático con Let's Encrypt y subdominio sslip.io).
#
# Antes: EC2 Ubuntu 24.04 con Elastic IP y Security Group abierto en
#        TCP 22 (tu IP), 80 y 443 (0.0.0.0/0). Detalle en
#        docs/DESPLIEGUE_CALC_ENGINE_T18.md
#
# Uso:
#   bash deploy/aws-ec2-deploy-t18.sh
# Opcionales:
#   DOMAIN=calc.mi-dominio.com     (dominio propio; debe apuntar a la IP)
#   CORS_ORIGIN=https://mi-front   (por defecto "*", sin credenciales)
#   BRANCH=HVT-IAN/t18-despliegue-calc
#   FORCE=1                        (omite la verificación de DNS)
# ============================================================================
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/Leonardo251207/plataforma-monitoreo-aire.git}"
APP_DIR="${APP_DIR:-$HOME/plataforma-monitoreo-aire}"
BRANCH="${BRANCH:-main}"
COMPOSE_DIR="deploy/calc-engine-https"
CORS_ORIGIN="${CORS_ORIGIN:-*}"

echo "=== [1/7] Verificando memoria Swap (evita OOM en t3.micro) ==="
if [ ! -f /swapfile ] && [ "$(free -m | awk '/^Mem:/{print $2}')" -lt 2500 ]; then
  sudo fallocate -l 1G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  echo "Swap de 1GB activada (el disco raíz es de 8 GB; 2 GB de swap no caben)."
else
  echo "Swap ya presente o RAM suficiente."
fi

echo "=== [2/7] Instalando Docker y Docker Compose (si faltan) ==="
if ! command -v docker >/dev/null 2>&1; then
  sudo apt-get update -y
  sudo apt-get install -y ca-certificates curl gnupg git
  sudo install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  sudo chmod a+r /etc/apt/keyrings/docker.gpg
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
    sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  sudo usermod -aG docker "$USER" || true
else
  echo "Docker ya instalado: $(docker --version)"
fi

echo "=== [3/7] Clonando / actualizando repositorio (rama: $BRANCH) ==="
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch origin
  git -C "$APP_DIR" checkout "$BRANCH"
  git -C "$APP_DIR" pull origin "$BRANCH"
else
  git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"

echo "=== [4/7] Resolviendo dominio público ==="
PUBLIC_IP="$(curl -fsS http://checkip.amazonaws.com | tr -d '[:space:]' || true)"
if [ -z "${DOMAIN:-}" ]; then
  [ -n "$PUBLIC_IP" ] || { echo "No se pudo detectar la IP pública; define DOMAIN=..."; exit 1; }
  DOMAIN="calc.$(echo "$PUBLIC_IP" | tr . -).sslip.io"
  echo "DOMAIN no definido: se usará $DOMAIN (sslip.io resuelve a $PUBLIC_IP)"
fi
DNS_IP="$(getent hosts "$DOMAIN" | awk '{print $1; exit}' || true)"
echo "IP pública de la instancia: ${PUBLIC_IP:-desconocida} | $DOMAIN resuelve a: ${DNS_IP:-nada}"
if [ "${FORCE:-0}" != "1" ] && [ -n "$PUBLIC_IP" ] && [ "$DNS_IP" != "$PUBLIC_IP" ]; then
  echo "✗ $DOMAIN no apunta a ${PUBLIC_IP}. Let's Encrypt no podrá emitir el certificado."
  echo "  Actualiza el DNS y vuelve a ejecutar (o usa FORCE=1)."
  exit 1
fi

echo "=== [5/7] Escribiendo $COMPOSE_DIR/.env ==="
cat > "$COMPOSE_DIR/.env" <<EOT
DOMAIN=${DOMAIN}
PUBLIC_IP=${PUBLIC_IP:-}
CORS_ORIGIN=${CORS_ORIGIN}
EOT
cat "$COMPOSE_DIR/.env"

echo "=== [6/7] Construyendo y levantando calc-engine + Caddy ==="
# El disco raíz por defecto (8 GB) se llena con capas de build antiguas.
AVAIL_MB="$(df -m /var/lib/docker 2>/dev/null | awk 'NR==2{print $4}' || echo 0)"
if [ "${AVAIL_MB:-0}" -lt 1500 ]; then
  echo "Espacio libre bajo (${AVAIL_MB} MB): limpiando caché de build de Docker..."
  sudo docker builder prune -af >/dev/null
fi
sudo docker compose -f "$COMPOSE_DIR/docker-compose.yml" --env-file "$COMPOSE_DIR/.env" up -d --build

echo "Esperando el certificado HTTPS (la primera vez puede tardar ~2 minutos)..."
BASE="https://${DOMAIN}"
OK=0
for i in $(seq 1 60); do
  if curl -fsS -m 5 -o /dev/null "${BASE}/health" 2>/dev/null; then OK=1; break; fi
  sleep 3
done

echo "=== [7/7] Verificaciones ==="
if [ "$OK" = "1" ]; then
  echo "OK  ${BASE}/health responde"
else
  echo "!!  ${BASE}/health aún no responde. Revisa: sudo docker logs --tail 80 aire_calc_caddy"
  exit 1
fi

HEALTH="$(curl -fsS -m 15 "${BASE}/health")"
echo "    $HEALTH"
echo "$HEALTH" | grep -q '"service":"calc-engine"' || { echo "!!  /health no reporta calc-engine"; exit 1; }

DOCS_CODE="$(curl -s -m 15 -o /dev/null -w '%{http_code}' "${BASE}/docs")"
if [ "$DOCS_CODE" = "200" ]; then echo "OK  Swagger en ${BASE}/docs"; else echo "!!  /docs respondió $DOCS_CODE"; fi

PAYLOAD="calc-engine/tests/fixtures/estaciones_pm25.json"
[ -f "$PAYLOAD" ] || { echo "!!  No se encontró $PAYLOAD"; exit 1; }

IDW_JSON="$(curl -fsS -m 60 -X POST "${BASE}/api/v1/calc/interpolar" \
  -H 'Content-Type: application/json' --data-binary "@${PAYLOAD}")"
printf '%s' "$IDW_JSON" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["metodo"]=="IDW"; assert len(d["celdas"])==d["filas"]*d["columnas"]; print("OK  IDW:", len(d["celdas"]), "celdas,", d["filas"], "x", d["columnas"])'

sed 's/"metodo": "IDW"/"metodo": "KRIGING"/' "$PAYLOAD" > /tmp/t18_kriging.json
KRIGING_JSON="$(curl -fsS -m 120 -X POST "${BASE}/api/v1/calc/interpolar" \
  -H 'Content-Type: application/json' --data-binary @/tmp/t18_kriging.json)"
printf '%s' "$KRIGING_JSON" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["metodo"]=="KRIGING"; assert len(d["celdas"])==d["filas"]*d["columnas"]; assert d.get("modeloVariograma"); print("OK  KRIGING:", len(d["celdas"]), "celdas, variograma", d["modeloVariograma"]["tipo"])'

DEM_JSON="$(curl -fsS -m 60 -X POST "${BASE}/api/v1/dem/importar" \
  -F "archivo=@calc-engine/tests/fixtures/dem_valido.asc;type=text/plain" \
  -F "nombre=smoke-t18" -F "maxCeldas=200")"
DEM_ID="$(printf '%s' "$DEM_JSON" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"
echo "OK  DEM importado: $DEM_ID"
curl -fsS -m 60 -o /dev/null -w 'OK  malla 3D: HTTP %{http_code}\n' "${BASE}/api/v1/dem/${DEM_ID}/malla-3d"

CORS_HEADER="$(curl -s -m 15 -i -X OPTIONS "${BASE}/api/v1/calc/interpolar" \
  -H "Origin: https://example.com" -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: content-type' | tr -d '\r' | grep -i '^access-control-allow-origin:' || true)"
if echo "$CORS_HEADER" | grep -qiE '(\*|https://example.com)'; then
  echo "OK  CORS preflight permitido ($CORS_HEADER)"
else
  echo "!!  CORS preflight no devolvió Access-Control-Allow-Origin"
fi

echo ""
echo "========================================================================"
echo "✅ DESPLIEGUE T18 (MOTOR DE CÁLCULO + HTTPS) COMPLETADO"
echo "Health   : ${BASE}/health"
echo "Swagger  : ${BASE}/docs"
echo "API base : ${BASE}/api/v1"
echo ""
echo "Para T19: CALC_UPSTREAM=${BASE}"
echo "  sudo docker compose -f deploy/frontend-https/docker-compose.yml --env-file deploy/frontend-https/.env up -d caddy"
echo "========================================================================"
