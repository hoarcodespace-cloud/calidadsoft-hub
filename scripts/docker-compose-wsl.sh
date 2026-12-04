#!/usr/bin/env bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

if ! command -v dockerd >/dev/null 2>&1; then
  sudo apt-get update -qq
  sudo apt-get install -y -qq docker.io docker-compose-v2
fi

sudo service docker start
sleep 2
sudo docker info >/dev/null

cd /mnt/c/Users/Rumina/Documents/Sekai/calidadsoft-hub/apps/web
sudo docker compose up -d
sudo docker compose ps
sudo docker compose exec -T postgres pg_isready -U calidad -d calidad_ide
echo "DOCKER_COMPOSE_OK"
