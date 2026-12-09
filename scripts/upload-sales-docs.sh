#!/usr/bin/env bash
# Chép file PDF "Tài liệu bán hàng" lên máy chủ chạy thật (không qua git, không qua deploy):
#   bash scripts/upload-sales-docs.sh [thư mục]      (mặc định: server/data/tai-lieu-ban-hang)
# Thư mục gồm các thư mục con theo nhóm sản phẩm (ngoi-am-duong, ngoi-hai, phu-kien-ngoi, lan-can, gach-co, linh-vat…),
# trong mỗi nhóm là file .pdf; số đầu tên ("1. Giá bán lẻ.pdf") quyết định thứ tự hiện, không hiện ra.
# Trên máy chủ thay toàn bộ /var/lib/so-ban-hang-gom/tai-lieu-ban-hang bằng bản này (bản cũ để ở tai-lieu-ban-hang.cu). Không cần khởi động lại.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="${1:-$ROOT/server/data/tai-lieu-ban-hang}"
SSH_EXE=/c/Windows/System32/OpenSSH/ssh.exe
[ -d "$SRC" ] || { echo "Không có thư mục $SRC"; exit 1; }

WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
tar -czf "$WORK/docs.tgz" -C "$SRC" .
echo "Đã đóng gói $(find "$SRC" -name '*.pdf' | wc -l) file PDF ($(du -h "$WORK/docs.tgz" | cut -f1))"

eval "$(grep -E '^SSH_(IP|PORT|USER|PASSWORD)=' "$ROOT/.env" | sed 's/\r$//; s/^/export /')"
printf '@powershell -NoProfile -Command "[Console]::Out.WriteLine($env:SSH_PASSWORD)"\r\n' > "$WORK/askpass.cmd"
export SSH_ASKPASS="$(cygpath -w "$WORK/askpass.cmd")" SSH_ASKPASS_REQUIRE=force DISPLAY=:0
ssh_run() { "$SSH_EXE" -p "$SSH_PORT" -o PreferredAuthentications=password -o PubkeyAuthentication=no \
  -o StrictHostKeyChecking=accept-new -o ConnectTimeout=20 "$SSH_USER@$SSH_IP" "$@"; }

ssh_run "cat > /tmp/tai-lieu-ban-hang.tgz" < "$WORK/docs.tgz"
ssh_run 'bash -s' <<'REMOTE'
set -eu
DATA=/var/lib/so-ban-hang-gom; D="$DATA/tai-lieu-ban-hang"
rm -rf "$D.moi" "$D.cu"; mkdir -p "$D.moi"
tar -xzf /tmp/tai-lieu-ban-hang.tgz -C "$D.moi" && rm -f /tmp/tai-lieu-ban-hang.tgz
chown -R --reference="$DATA" "$D.moi"; chmod -R u+rwX,go+rX "$D.moi"
[ -d "$D" ] && mv "$D" "$D.cu"; mv "$D.moi" "$D"
echo "Đã chép lên máy chủ:"; find "$D" -name '*.pdf' | sed "s|$D/||" | sort
REMOTE
