#!/usr/bin/env bash
# Marea: installazione e aggiornamento su Debian/Ubuntu (contenitore LXC di Proxmox o macchina virtuale).
#   bash install.sh            installa o aggiorna all'ultima versione stabile
#   MAREA_CHANNEL=beta bash install.sh    anche le beta
#   MAREA_VERSION=2026.12.1-beta.7 bash install.sh    versione precisa
# Dopo l'installazione il comando "marea-update" ripete l'aggiornamento.
set -euo pipefail

REPO="Rotolino37/marea"
NODE_MAJOR=22
PREFIX=/opt/marea
DATA=/var/lib/marea
CONF=/etc/marea
# canale ricordato fra un aggiornamento e l'altro
CHANNEL="${MAREA_CHANNEL:-$(cat "$CONF/channel" 2>/dev/null || echo stable)}"
[ "$CHANNEL" = beta ] || CHANNEL=stable

say() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mErrore:\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || die "esegui come root"
command -v apt-get >/dev/null || die "serve Debian o Ubuntu"

say "Pacchetti di base"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl ca-certificates openssl xz-utils tar coreutils >/dev/null

case "$(uname -m)" in
  x86_64) NARCH=x64 ;;
  aarch64) NARCH=arm64 ;;
  *) die "architettura non supportata: $(uname -m)" ;;
esac

# ---------- Node.js (binario ufficiale, verificato con SHA-256) ----------
NODE_DIR="$PREFIX/node"
need_node=1
if [ -x "$NODE_DIR/bin/node" ] && "$NODE_DIR/bin/node" -e "process.exit(+process.versions.node.split('.')[0] >= $NODE_MAJOR ? 0 : 1)"; then need_node=0; fi
if [ $need_node = 1 ]; then
  say "Node.js $NODE_MAJOR"
  base="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
  sums=$(curl -fsSL "$base/SHASUMS256.txt")
  file=$(printf '%s\n' "$sums" | awk -v a="linux-$NARCH.tar.xz" '$2 ~ a"$" {print $2; exit}')
  [ -n "$file" ] || die "Node.js non trovato per linux-$NARCH"
  tmp=$(mktemp -d)
  curl -fsSL "$base/$file" -o "$tmp/$file"
  (cd "$tmp" && printf '%s\n' "$sums" | grep " $file\$" | sha256sum -c - >/dev/null) || die "checksum di Node.js non valido"
  rm -rf "$NODE_DIR" && mkdir -p "$NODE_DIR"
  tar -xJf "$tmp/$file" -C "$NODE_DIR" --strip-components=1
  rm -rf "$tmp"
fi
NODE="$NODE_DIR/bin/node"

# ---------- versione di Marea ----------
api="https://api.github.com/repos/$REPO"
if [ -n "${MAREA_VERSION:-}" ]; then
  VER="${MAREA_VERSION#v}"
else
  say "Cerco l'ultima versione ($CHANNEL)"
  # l'elenco delle release di GitHub a volte omette le più recenti: guardo i tag
  VER=$(curl -fsSL "$api/tags?per_page=50" | "$NODE" -e '
    const tags = JSON.parse(require("fs").readFileSync(0, "utf8")).map((t) => t.name.replace(/^v/, "")).filter((v) => /^\d+\.\d+\.\d+(-[a-z]+\.\d+)?$/.test(v));
    const beta = process.argv[1] === "beta";
    const key = (v) => { const [a, p] = v.split("-"); const n = a.split(".").map(Number); const pre = p ? +p.split(".")[1] : Infinity; return [...n, pre]; };
    const cmp = (x, y) => { const a = key(x), b = key(y); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return 0; };
    console.log(tags.filter((v) => beta || !v.includes("-")).sort(cmp).reverse().join("\n"));' "$CHANNEL" | while read -r v; do
      # prima versione con il pacchetto server già caricato
      if curl -fsSL "$api/releases/tags/v$v" 2>/dev/null | grep -q "marea-server-$v.tar.gz\""; then echo "$v"; break; fi
    done)
  [ -n "$VER" ] || die "nessuna versione con il pacchetto server trovata"
fi

CUR=""
[ -f "$PREFIX/app/package.json" ] && CUR=$("$NODE" -p "require('$PREFIX/app/package.json').version" 2>/dev/null || true)
newer() { "$NODE" -e '
  const k = (v) => { const [a, p] = v.split("-"); return [...a.split(".").map(Number), p ? +p.split(".")[1] : Infinity]; };
  const a = k(process.argv[1]), b = k(process.argv[2]);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) process.exit(a[i] > b[i] ? 0 : 1);
  process.exit(1);' "$1" "$2"; }
if [ "$CUR" = "$VER" ]; then
  say "Marea $VER è già installata"
elif [ -n "$CUR" ] && [ -z "${MAREA_VERSION:-}" ] && newer "$CUR" "$VER"; then
  say "Installata la $CUR, più recente della $VER ($CHANNEL): nessun cambio"
else
  say "Scarico Marea $VER"
  tmp=$(mktemp -d)
  url="https://github.com/$REPO/releases/download/v$VER/marea-server-$VER.tar.gz"
  curl -fsSL "$url" -o "$tmp/m.tar.gz"
  curl -fsSL "$url.sha256" -o "$tmp/m.sha256"
  (cd "$tmp" && awk '{print $1"  m.tar.gz"}' m.sha256 | sha256sum -c - >/dev/null) || die "checksum del pacchetto non valido"
  rm -rf "$PREFIX/app.new" && mkdir -p "$PREFIX/app.new"
  tar -xzf "$tmp/m.tar.gz" -C "$PREFIX/app.new" --strip-components=1
  rm -rf "$tmp"
  [ -d "$PREFIX/app" ] && rm -rf "$PREFIX/app.old" && mv "$PREFIX/app" "$PREFIX/app.old"
  mv "$PREFIX/app.new" "$PREFIX/app"
  chown -R root:root "$PREFIX/app" && chmod -R go-w "$PREFIX/app"
fi

# ---------- utente, cartelle, configurazione ----------
id marea >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin marea
install -d -m 700 -o marea -g marea "$DATA"
install -d -m 750 -o root -g marea "$CONF"
echo "$CHANNEL" > "$CONF/channel"
if [ ! -f "$CONF/marea.env" ]; then
  cat > "$CONF/marea.env" <<'ENV'
# Configurazione di Marea (riavvia con: systemctl restart marea)
MAREA_DATA=/var/lib/marea
MAREA_PORT=8443
# Indirizzo con cui apri Marea (serve per i link di invito):
#MAREA_PUBLIC_URL=https://marea.casa.lan:8443
# Altri nomi o IP nel certificato autofirmato, separati da virgola:
#MAREA_TLS_SAN=marea.casa.lan
# Servizi AI aggiuntivi per l'assistente, per esempio Ollama in rete locale
#MAREA_AI_HOSTS=192.168.1.20:11434
# Dietro un reverse proxy HTTPS (Caddy, Nginx Proxy Manager, Traefik):
#MAREA_TLS=off
#MAREA_PORT=8080
#MAREA_TRUST_PROXY=1
#MAREA_HSTS=1
# Certificato proprio:
#MAREA_TLS=files
#MAREA_TLS_CERT=/etc/marea/cert.pem
#MAREA_TLS_KEY=/etc/marea/key.pem
ENV
  chmod 640 "$CONF/marea.env" && chown root:marea "$CONF/marea.env"
fi

cat > /etc/systemd/system/marea.service <<UNIT
[Unit]
Description=Marea, portafoglio cifrato
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=marea
Group=marea
EnvironmentFile=$CONF/marea.env
ExecStart=$NODE $PREFIX/app/server.mjs
Restart=on-failure
RestartSec=3
# isolamento
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
LockPersonality=yes
RestrictNamespaces=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
AmbientCapabilities=CAP_NET_BIND_SERVICE
ReadWritePaths=$DATA
UMask=0077

[Install]
WantedBy=multi-user.target
UNIT

cat > /usr/local/bin/marea-update <<'UPD'
#!/usr/bin/env bash
# Aggiorna Marea all'ultima versione (MAREA_CHANNEL=beta per le beta).
set -euo pipefail
curl -fsSL https://raw.githubusercontent.com/Rotolino37/marea/main/deploy/lxc/install.sh -o /tmp/marea-install.sh
bash /tmp/marea-install.sh
UPD
chmod 755 /usr/local/bin/marea-update

cat > /usr/local/bin/marea-reset-admin <<RST
#!/usr/bin/env bash
# Elimina l'account amministratore e crea un nuovo setup.txt. Utenti e portafogli restano.
set -euo pipefail
systemctl stop marea
set -a; . $CONF/marea.env; set +a
runuser -u marea -- $NODE $PREFIX/app/server.mjs reset-admin
systemctl start marea
RST
chmod 700 /usr/local/bin/marea-reset-admin

systemctl daemon-reload
systemctl enable marea >/dev/null 2>&1
systemctl restart marea || true
sleep 2
# alcuni contenitori LXC senza "nesting" non permettono l'isolamento di systemd: lo riduco
if ! systemctl is-active --quiet marea && systemctl show marea -p ExecMainStatus --value | grep -qx 226; then
  say "Isolamento di systemd non disponibile in questo contenitore: uso una configurazione ridotta"
  mkdir -p /etc/systemd/system/marea.service.d
  printf '[Service]\nProtectSystem=no\nProtectHome=no\nPrivateTmp=no\nPrivateDevices=no\nProtectKernelTunables=no\nProtectKernelModules=no\nProtectControlGroups=no\nRestrictNamespaces=no\n' > /etc/systemd/system/marea.service.d/lxc.conf
  systemctl daemon-reload
  systemctl restart marea
fi

say "Avvio"
for _ in $(seq 1 20); do
  if runuser -u marea -- env $(grep -v '^#' "$CONF/marea.env" | xargs) "$NODE" "$PREFIX/app/server.mjs" health 2>/dev/null; then break; fi
  sleep 1
done
systemctl is-active --quiet marea || { journalctl -u marea -n 30 --no-pager; die "il servizio non è partito"; }

IP=$(hostname -I 2>/dev/null | awk '{print $1}')
PORT=$(grep -E '^MAREA_PORT=' "$CONF/marea.env" | tail -1 | cut -d= -f2); PORT=${PORT:-8443}
echo
say "Marea $VER è attiva: https://${IP:-<indirizzo>}:$PORT"
if [ -f "$DATA/setup.txt" ]; then
  echo "    Codice di prima configurazione (file $DATA/setup.txt):"
  grep 'Codice:' "$DATA/setup.txt" | sed 's/^/    /'
fi
echo "    Il certificato è autofirmato: il browser chiede di confermare la prima volta."
echo "    Impronta: $(journalctl -u marea -n 50 --no-pager 2>/dev/null | grep -o 'SHA-256 del certificato: .*' | tail -1 | cut -d: -f2- )"
