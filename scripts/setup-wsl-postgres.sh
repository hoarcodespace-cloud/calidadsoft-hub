#!/usr/bin/env bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

sudo apt-get update -qq
sudo apt-get install -y -qq postgresql postgresql-contrib
sudo service postgresql start

if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='calidad'" | grep -q 1; then
  sudo -u postgres psql -c "CREATE USER calidad WITH PASSWORD 'calidad' SUPERUSER"
fi

if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='calidad_ide'" | grep -q 1; then
  sudo -u postgres createdb -O calidad calidad_ide
fi

CONF="$(ls /etc/postgresql/*/main/postgresql.conf | head -1)"
HBA="$(ls /etc/postgresql/*/main/pg_hba.conf | head -1)"

sudo sed -i "s/^#\?listen_addresses.*/listen_addresses = '*'/" "$CONF"
if ! grep -q "0.0.0.0/0" "$HBA"; then
  echo 'host all all 0.0.0.0/0 md5' | sudo tee -a "$HBA" >/dev/null
fi

sudo service postgresql restart
sudo -u postgres psql -c '\l' | grep calidad || true
ss -ltn | grep 5432 || true
echo "WSL Postgres ready"
