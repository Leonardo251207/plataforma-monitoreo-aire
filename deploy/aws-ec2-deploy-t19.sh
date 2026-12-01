#!/usr/bin/env bash
# ============================================================================
# Despliegue del Frontend con HTTPS en una instancia EC2 propia (Ubuntu 24.04 / 22.04) — T19 (Santos)
# Contenedores: frontend (React+Vite+nginx) + Caddy (certificado Let's Encrypt automático y proxy a backend/motor).
#
# Antes: (1) EC2 con Elastic IP, (2) Security Group con TCP 22, 80 y 443.  Detalle en docs/DESPLIEGUE_FRONTEND_T19.md
#
# Uso (el dominio se deriva solo de la IP pública con sslip.io: 3.80.1.2 → 3-80-1-2.sslip.io):
#   bash deploy/aws-ec2-deploy-t19.sh
# Opcionales:
#   DOMAIN=mi-dominio.duckdns.org              (dominio propio; debe apuntar a la IP de la instancia)
#   API_BASE=https://18-232-216-137.sslip.io   (backend HTTPS de T17; llamada directa desde el navegador)
#   API_MODE=proxy                             (si el CORS del backend bloquea: Caddy reenvía /api al backend)
#   CALC_UPSTREAM=https://<IP_MOTOR>.sslip.io  (motor de T18; sin él, el mapa usa el cálculo local de respaldo)
#   FORCE=1                                    (omite la verificación de DNS)
# ============================================================================
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/Leonardo251207/plataforma-monitoreo-aire.git}"
APP_DIR="${APP_DIR:-$HOME/plataforma-monitoreo-aire}"
API_BASE="${API_BASE:-https://18-232-216-137.sslip.io}"
API_MODE="${API_MODE:-direct}"
CALC_UPSTREAM="${CALC_UPSTREAM:-http://127.0.0.1:8000}"
if [ "$API_MODE" = "proxy" ]; then VITE_API_URL="/api/v1"; else VITE_API_URL="${API_BASE}/api/v1"; fi
COMPOSE_DIR="deploy/frontend-https"

echo "=== [1/7] Verificando memoria Swap (el build de Vite necesita ~1.5 GB) ==="
if [ ! -f /swapfile ] && [ "$(free -m | awk '/^Mem:/{print $2}')" -lt 2500 ]; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  echo "Swap de 2GB activada."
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
fi

echo "=== [3/7] Clonando / actualizando repositorio ==="
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull origin main
else
  git clone "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"

echo "=== [4/7] Verificando que el dominio apunte a esta instancia ==="
PUBLIC_IP="$(curl -fsS http://checkip.amazonaws.com 2>/dev/null | tr -d '[:space:]' || true)"
if [ -z "${DOMAIN:-}" ]; then
  [ -n "$PUBLIC_IP" ] || { echo "No se pudo detectar la IP pública; define DOMAIN=..."; exit 1; }
  DOMAIN="$(echo "$PUBLIC_IP" | tr . -).sslip.io"
  echo "DOMAIN no definido: se usará $DOMAIN (sslip.io resuelve a $PUBLIC_IP)"
fi
DNS_IP="$(getent hosts "$DOMAIN" | awk '{print $1; exit}' || true)"
echo "IP pública de la instancia: ${PUBLIC_IP:-desconocida} | $DOMAIN resuelve a: ${DNS_IP:-nada}"
if [ "${FORCE:-0}" != "1" ] && [ -n "$PUBLIC_IP" ] && [ "$DNS_IP" != "$PUBLIC_IP" ]; then
  echo "✗ $DOMAIN no apunta a ${PUBLIC_IP}. Let's Encrypt no podrá emitir el certificado."
  echo "  Actualiza el registro DNS (DuckDNS/No-IP), espera 1-2 minutos y vuelve a ejecutar (o usa FORCE=1)."
  exit 1
fi

echo "=== [5/7] Escribiendo $COMPOSE_DIR/.env ==="
cat > "$COMPOSE_DIR/.env" <<EOT
DOMAIN=${DOMAIN}
VITE_API_URL=${VITE_API_URL}
API_UPSTREAM=${API_BASE}
CALC_UPSTREAM=${CALC_UPSTREAM}
EOT
cat "$COMPOSE_DIR/.env"

echo "=== [6/7] Construyendo y levantando frontend + Caddy ==="
sudo docker compose -f "$COMPOSE_DIR/docker-compose.yml" --env-file "$COMPOSE_DIR/.env" up -d --build

echo "Esperando el certificado HTTPS (puede tardar hasta ~2 minutos la primera vez)..."
OK=0
for i in $(seq 1 60); do
  if curl -fsS -o /dev/null "https://${DOMAIN}/" 2>/dev/null; then OK=1; break; fi
  sleep 3
done

echo "=== [7/7] Verificaciones ==="
if [ "$OK" = "1" ]; then echo "OK  https://${DOMAIN}/ responde con certificado válido"; else
  echo "!!  https://${DOMAIN}/ aún no responde. Revisa: sudo docker logs --tail 50 aire_caddy"; fi
if [ "$API_MODE" = "proxy" ]; then LOGIN_URL="https://${DOMAIN}/api/v1/auth/login"; else LOGIN_URL="${API_BASE}/api/v1/auth/login"; fi
LOGIN="$(curl -fsS -m 15 "$LOGIN_URL" -H 'Content-Type: application/json' \
  -d '{"email":"admin@aire.local","password":"Aire2026!"}' 2>/dev/null || true)"
if echo "$LOGIN" | grep -q '"token"'; then echo "OK  backend (login de prueba correcto): $LOGIN_URL"; else
  echo "!!  no se pudo iniciar sesión en $LOGIN_URL. ¿Está arriba T17 con HTTPS?"; fi
if [ "$API_MODE" != "proxy" ]; then
  ACAO="$(curl -s -m 15 -i -X OPTIONS "${API_BASE}/api/v1/auth/login" -H "Origin: https://${DOMAIN}" \
    -H 'Access-Control-Request-Method: POST' -H 'Access-Control-Request-Headers: content-type,authorization' \
    | tr -d '\r' | grep -i '^access-control-allow-origin:' || true)"
  if echo "$ACAO" | grep -qiE "(\*|https://${DOMAIN})"; then echo "OK  CORS del backend acepta https://${DOMAIN}"; else
    echo "!!  CORS del backend NO acepta https://${DOMAIN}. Pídele a Leo agregarlo a CORS_ORIGIN (o ejecuta con API_MODE=proxy)."; fi
fi
CALC_CODE="$(curl -s -m 15 -o /dev/null -w '%{http_code}' -X POST "https://${DOMAIN}/calc/interpolar" -H 'Content-Type: application/json' -d '{}' || true)"
case "$CALC_CODE" in
  422|200|400) echo "OK  proxy /calc → motor de cálculo (HTTP $CALC_CODE)";;
  *) echo "!!  motor de cálculo no disponible (HTTP $CALC_CODE): T18 pendiente; el mapa usará el cálculo local de respaldo";;
esac

echo ""
echo "========================================================================"
echo "✅ DESPLIEGUE T19 (FRONTEND + HTTPS) COMPLETADO"
echo "URL pública : https://${DOMAIN}"
echo "Cambiar la URL del backend requiere reconstruir: vuelve a ejecutar este script."
echo "Cambiar solo el motor (CALC_UPSTREAM): editar $COMPOSE_DIR/.env y"
echo "  sudo docker compose -f $COMPOSE_DIR/docker-compose.yml --env-file $COMPOSE_DIR/.env up -d caddy"
echo "========================================================================"
