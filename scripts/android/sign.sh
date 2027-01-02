#!/bin/sh
# Signs the list with the newest version, see decision 0015: sign.sh key.pem lines > latest
# For a .p12 the password is the first line that it reads.
set -eu
case $1 in
  *.p12) key=$(openssl pkcs12 -in "$1" -nocerts -noenc -passin stdin) ;;
  *) key=$(cat "$1") ;;
esac
# As in Latest.java, the kind of key decides how: RSA with PKCS #1, or ECDSA.
signature=$(printf '%s\n' "$key" | openssl dgst -sha256 -sign /dev/stdin "$2" | openssl base64 -A)
[ -n "$signature" ]
printf '%s\n' "$signature"
cat "$2"
