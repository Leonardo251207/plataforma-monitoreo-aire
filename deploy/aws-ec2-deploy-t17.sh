#!/usr/bin/env bash
# ============================================================================
# Script de Despliegue Automático en AWS EC2 (Ubuntu 24.04 / 22.04)
# Tarea T17 (Leonardo): PostgreSQL/PostGIS + Backend API en Docker
# ============================================================================
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/Leonardo251207/plataforma-monitoreo-aire.git}"
APP_DIR="${APP_DIR:-$HOME/plataforma-monitoreo-aire}"

echo "=== [1/6] Verificando memoria Swap (evita OOM en t2.micro / t3.micro) ==="
if [ ! -f /swapfile ] && [ "$(free -m | awk '/^Mem:/{print $2}')" -lt 2500 ]; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  echo "Swap de 2GB activada."
fi

echo "=== [2/6] Instalando Docker y Docker Compose ==="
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

echo "=== [3/6] Clonando / actualizando repositorio ==="
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull origin main
else
  git clone "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"

echo "=== [4/6] Configurando archivo .env de producción ==="
if [ ! -f .env ]; then
  JWT_GEN="$(openssl rand -hex 32)"
  PG_PASS="$(openssl rand -hex 16)"
  cat > .env <<EOF
POSTGRES_USER=aire_admin
POSTGRES_PASSWORD=${PG_PASS}
POSTGRES_DB=monitoreo_aire
POSTGRES_PORT=5432
PORT=4000
JWT_SECRET=${JWT_GEN}
JWT_EXPIRES_IN=8h
CORS_ORIGIN=*
EOF
  echo ".env generado con credenciales seguras."
else
  echo ".env ya existe, se conserva."
fi

echo "=== [5/6] Levantando PostgreSQL/PostGIS y Backend API ==="
sudo docker compose up -d --build postgres backend

echo "Esperando a que el Backend responda en /health..."
for i in $(seq 1 30); do
  if curl -fsS http://localhost:4000/health >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo "=== [6/6] Ejecutando seed inicial (4 roles, 4 usuarios, DEM, 6 estaciones SINAICA) ==="
sudo docker compose exec -T backend npm run seed

PUBLIC_IP="$(curl -fsS http://checkip.amazonaws.com 2>/dev/null || echo 'TU_IP_PUBLICA_EC2')"
echo ""
echo "========================================================================"
echo "✅ DESPLIEGUE T17 COMPLETADO CON ÉXITO"
echo "Health check : http://${PUBLIC_IP}:4000/health"
echo "Swagger Docs : http://${PUBLIC_IP}:4000/api/docs"
echo "API Base URL : http://${PUBLIC_IP}:4000/api/v1"
echo "========================================================================"
