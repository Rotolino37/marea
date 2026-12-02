#!/usr/bin/env bash
# Marea su Proxmox VE: crea un contenitore LXC Debian non privilegiato e ci installa Marea.
# Da eseguire nella shell del nodo Proxmox (come root):
#   bash -c "$(curl -fsSL https://raw.githubusercontent.com/Rotolino37/marea/main/deploy/proxmox/marea-lxc.sh)"
# Valori predefiniti modificabili con variabili d'ambiente, per esempio:
#   CTID=150 STORAGE=local-zfs BRIDGE=vmbr1 IP=192.168.1.50/24 GW=192.168.1.1 MAREA_CHANNEL=beta bash marea-lxc.sh
# MAREA_YES=1 salta le domande.
set -euo pipefail

say() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mErrore:\033[0m %s\n' "$*" >&2; exit 1; }
ask() { # ask VAR "domanda" default
  local v="${!1:-}"; [ -n "$v" ] && return
  if [ "${MAREA_YES:-0}" = 1 ] || [ ! -t 0 ]; then printf -v "$1" '%s' "$3"; return; fi
  read -rp "$2 [$3]: " v; printf -v "$1" '%s' "${v:-$3}"
}

command -v pct >/dev/null && command -v pveam >/dev/null || die "questo script va eseguito su un nodo Proxmox VE"
[ "$(id -u)" = 0 ] || die "esegui come root"

NEXT=$(pvesh get /cluster/nextid 2>/dev/null || echo 150)
ask CTID "ID del contenitore" "$NEXT"
ask CTNAME "Nome host" "marea"
ask STORAGE "Storage per il disco" "local-lvm"
ask TSTORE "Storage per i template" "local"
ask DISK "Disco (GB)" "4"
ask RAM "Memoria (MB)" "512"
ask CORES "Core" "1"
ask BRIDGE "Bridge di rete" "vmbr0"
ask IP "Indirizzo IPv4 (dhcp oppure 192.168.1.50/24)" "dhcp"
[ "$IP" != dhcp ] && ask GW "Gateway" "$(ip route | awk '/default/ {print $3; exit}')"
ask MAREA_CHANNEL "Canale (stable o beta)" "stable"

pct status "$CTID" >/dev/null 2>&1 && die "il contenitore $CTID esiste già"

say "Template Debian"
pveam update >/dev/null
TPL=$(pveam available --section system | awk '{print $2}' | grep -E '^debian-12-standard_.*_amd64\.tar\.(zst|gz|xz)$' | sort -V | tail -1)
[ -n "$TPL" ] || die "template Debian non trovato (pveam available)"
pveam list "$TSTORE" | grep -q "$TPL" || pveam download "$TSTORE" "$TPL" >/dev/null

NET="name=eth0,bridge=$BRIDGE,ip=$IP"
[ "$IP" != dhcp ] && NET="$NET,gw=$GW"

say "Creo il contenitore $CTID ($CTNAME)"
# non privilegiato; "nesting" serve all'isolamento del servizio con systemd. Nessuna password di root:
# si entra con "pct enter $CTID" dal nodo.
pct create "$CTID" "$TSTORE:vztmpl/$TPL" \
  --hostname "$CTNAME" --cores "$CORES" --memory "$RAM" --swap 256 \
  --rootfs "$STORAGE:$DISK" --net0 "$NET" \
  --unprivileged 1 --features nesting=1 --onboot 1 --ostype debian \
  --description "Marea - portafoglio cifrato. Dati in /var/lib/marea. Aggiornamento: pct exec $CTID -- marea-update" >/dev/null
pct start "$CTID"

say "Attendo la rete"
for _ in $(seq 1 60); do
  pct exec "$CTID" -- sh -c 'ip -4 route | grep -q default && getent hosts github.com >/dev/null' 2>/dev/null && break
  sleep 1
done

say "Installo Marea nel contenitore"
pct exec "$CTID" -- bash -c "apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl ca-certificates >/dev/null"
pct exec "$CTID" -- bash -c "curl -fsSL https://raw.githubusercontent.com/Rotolino37/marea/main/deploy/lxc/install.sh -o /root/marea-install.sh && MAREA_CHANNEL=$MAREA_CHANNEL bash /root/marea-install.sh"

echo
say "Fatto. Comandi utili dal nodo Proxmox:"
echo "    pct exec $CTID -- cat /var/lib/marea/setup.txt     codice di prima configurazione"
echo "    pct exec $CTID -- marea-update                    aggiorna Marea"
echo "    pct exec $CTID -- journalctl -u marea -f          registro del servizio"
echo "    pct exec $CTID -- marea-reset-admin               nuovo amministratore (utenti e dati restano)"
echo "    vzdump $CTID                                      copia del contenitore (i dati restano cifrati)"
