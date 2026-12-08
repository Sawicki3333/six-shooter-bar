#!/usr/bin/env bash
# Zapora: gra (port 80) dostępna TYLKO przez Cloudflare (czyli tylko przez sixshooterbar.pl).
# Wejście prosto na IP serwera przestanie działać. SSH zostaje otwarte.
# Uruchom jako root:  bash firewall_cloudflare.sh
# Cofnięcie:          bash firewall_cloudflare.sh off
set -euo pipefail
PORT=${PORT:-80}
if [ "$(id -u)" -ne 0 ]; then echo "Uruchom jako root."; exit 1; fi
command -v ufw >/dev/null 2>&1 || { echo "Instaluję ufw..."; apt-get update -qq && apt-get install -y -qq ufw >/dev/null; }

if [ "${1:-}" = "off" ]; then
  rm -f /etc/chinczyk-cloudflare-only
  ufw allow "$PORT"/tcp >/dev/null
  echo "Wyłączone: port $PORT znowu otwarty dla wszystkich."; exit 0
fi

# 1) SSH zawsze otwarte (żeby się nie odciąć od serwera)
SSH_PORTS=$(ss -tlnp 2>/dev/null | awk '/sshd/ {n=split($4,a,":"); print a[n]}' | sort -u)
[ -z "$SSH_PORTS" ] && SSH_PORTS=22
for p in $SSH_PORTS; do ufw allow "$p"/tcp >/dev/null; echo "SSH otwarte na porcie $p"; done

# 2) Aktualna lista adresów Cloudflare (z zapasową listą, gdyby pobieranie nie wyszło)
V4=$(curl -fsS --max-time 10 https://www.cloudflare.com/ips-v4 || true)
V6=$(curl -fsS --max-time 10 https://www.cloudflare.com/ips-v6 || true)
[ -z "$V4" ] && V4="173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18 108.162.192.0/18 190.93.240.0/20 188.114.96.0/20 197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13 104.24.0.0/14 172.64.0.0/13 131.0.72.0/22"
[ -z "$V6" ] && V6="2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32 2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32"

# 3) Usuwamy ogólne otwarcie portu gry i wpuszczamy tylko Cloudflare
ufw delete allow "$PORT"/tcp >/dev/null 2>&1 || true
ufw delete allow "$PORT" >/dev/null 2>&1 || true
for net in $V4 $V6; do ufw allow proto tcp from "$net" to any port "$PORT" comment cloudflare >/dev/null; done

ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw --force enable >/dev/null
touch /etc/chinczyk-cloudflare-only
echo
echo "Gotowe: gra działa tylko przez https://sixshooterbar.pl (Cloudflare)."
echo "Wejście na http://$(hostname -I | awk '{print $1}') nie będzie już działać."
echo "Cofnięcie: bash firewall_cloudflare.sh off"
