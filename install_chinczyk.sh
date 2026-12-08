#!/usr/bin/env bash
# Instalator gry Chińczyk online na VPS (Ubuntu/Debian).
# Uruchom jako root w folderze, w którym leżą: server.js, folder public/ i ten skrypt:
#   bash install_chinczyk.sh
# Ponowne uruchomienie = aktualizacja (np. po zmianach w plikach).
set -euo pipefail

DIR=/opt/chinczyk
SVC=chinczyk
PORT=${PORT:-80}

if [ "$(id -u)" -ne 0 ]; then echo "Uruchom jako root."; exit 1; fi
[ -f server.js ] && [ -f public/index.html ] || { echo "Brak server.js albo public/index.html w bieżącym folderze."; exit 1; }

# Node.js (wystarczy wersja 18+ z repozytorium Ubuntu)
if ! command -v node >/dev/null 2>&1; then
  echo "Instaluję Node.js..."
  apt-get update -qq && apt-get install -y -qq nodejs >/dev/null
fi
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
if [ "$NODE_MAJOR" -lt 18 ]; then echo "Node.js $NODE_MAJOR jest za stary (potrzeba 18+)."; exit 1; fi
echo "Node.js $(node -v)"

id chinczyk >/dev/null 2>&1 || useradd --system --home "$DIR" --shell /usr/sbin/nologin chinczyk
mkdir -p "$DIR/public"
install -m 644 server.js "$DIR/server.js"
cp -r public/. "$DIR/public/"
chown -R chinczyk:chinczyk "$DIR"

# hasło do panelu admina (tworzone raz, potem zostaje to samo)
KEYF=/etc/chinczyk-admin.key
if [ ! -s "$KEYF" ]; then node -e 'process.stdout.write(require("crypto").randomBytes(12).toString("hex"))' > "$KEYF"; chmod 600 "$KEYF"; fi
ADMIN_KEY=$(cat "$KEYF")

# --- TURN (coturn): pośrednik dla kamerek w Czółku, gdy dwie osoby nie mogą połączyć się bezpośrednio
TURN_KEYF=/etc/chinczyk-turn.key
PUBIP=$(curl -s4 --max-time 5 https://ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
TURN_SECRET=""
if [ "${NO_TURN:-0}" != "1" ]; then
  if ! command -v turnserver >/dev/null 2>&1; then echo "Instaluję coturn (kamerki w Czółku)..."; (apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq coturn >/dev/null) || echo "Nie udało się zainstalować coturn — kamerki zadziałają, ale nie u wszystkich."; fi
  if command -v turnserver >/dev/null 2>&1; then
    if [ ! -s "$TURN_KEYF" ]; then node -e 'process.stdout.write(require("crypto").randomBytes(24).toString("hex"))' > "$TURN_KEYF"; chmod 600 "$TURN_KEYF"; fi
    TURN_SECRET=$(cat "$TURN_KEYF")
    cat > /etc/turnserver.conf <<TEOF
listening-port=3478
external-ip=$PUBIP
min-port=49160
max-port=49260
realm=sixshooterbar.pl
use-auth-secret
static-auth-secret=$TURN_SECRET
fingerprint
no-tls
no-dtls
no-cli
no-multicast-peers
no-loopback-peers
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=100.64.0.0-100.127.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
user-quota=12
total-quota=300
max-bps=600000
log-file=/var/log/turnserver.log
simple-log
TEOF
    [ -f /etc/default/coturn ] && sed -i 's/^#\?TURNSERVER_ENABLED=.*/TURNSERVER_ENABLED=1/' /etc/default/coturn
    systemctl enable coturn >/dev/null 2>&1 || true
    systemctl restart coturn && echo "TURN (coturn) działa na porcie 3478." || echo "coturn nie wystartował: journalctl -u coturn -n 20"
    if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
      ufw allow 3478/udp >/dev/null; ufw allow 3478/tcp >/dev/null; ufw allow 49160:49260/udp >/dev/null; echo "Firewall: otwarte porty TURN (3478, 49160-49260/udp)"
    fi
  fi
fi

cat > /etc/systemd/system/$SVC.service <<EOF
[Unit]
Description=Chinczyk online (gra przegladarkowa)
After=network-online.target
Wants=network-online.target

[Service]
User=chinczyk
WorkingDirectory=$DIR
Environment=PORT=$PORT
# Ile pokoi naraz (1 = jeden wspólny stół, reszta ogląda). Zmień i zrób: systemctl daemon-reload && systemctl restart chinczyk
Environment=MAX_ROOMS=${MAX_ROOMS:-400}
Environment=ADMIN_KEY=$ADMIN_KEY
Environment=TURN_SECRET=$TURN_SECRET
Environment=TURN_HOST=$PUBIP
ExecStart=$(command -v node) $DIR/server.js
Restart=always
RestartSec=3
AmbientCapabilities=CAP_NET_BIND_SERVICE
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF

if [ -f /etc/chinczyk-cloudflare-only ]; then
  echo "Firewall: gra dostępna tylko przez Cloudflare (bez zmian)"
elif command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow "$PORT"/tcp >/dev/null && echo "Firewall: otwarty port $PORT/tcp"
fi

systemctl daemon-reload
systemctl enable "$SVC" >/dev/null 2>&1
systemctl restart "$SVC"
sleep 1.5
if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "Serwer gry działa."
else
  echo "Coś poszło nie tak. Log:"; journalctl -u "$SVC" -n 20 --no-pager; exit 1
fi
IP=$(curl -s4 --max-time 5 https://ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
if [ "$PORT" = "80" ]; then URL="http://$IP"; else URL="http://$IP:$PORT"; fi
echo
echo "Gotowe! Wejdź na:  $URL"
echo "Log:      journalctl -u $SVC -f"
echo "Restart:  systemctl restart $SVC"
echo
echo "Panel admina: https://sixshooterbar.pl/admin"
echo "  login: admin"
echo "  hasło: $ADMIN_KEY"
echo "  (hasło jest zapisane w $KEYF, pokażesz je znowu komendą: cat $KEYF)"
