#!/bin/sh
# Regenerate the synthetic signer fixtures in ./signer with OpenSSL 3.4 or newer.
# The keys are random, so update the bag fingerprints and serial checks in the tests afterwards.
set -eu
cd "$(dirname "$0")"
out=$PWD/signer
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"

openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out ca.key 2>/dev/null
openssl req -x509 -new -key ca.key -subj "/C=US/O=Modus Test, Inc./OU=Fixtures/CN=Modus Test CA" \
  -set_serial 1 -not_before 20260101000000Z -not_after 21260101000000Z \
  -addext "basicConstraints=critical,CA:true" -addext "keyUsage=critical,keyCertSign,cRLSign" -out ca.pem

openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out signer.key 2>/dev/null
openssl req -new -key signer.key -subj "/C=US/CN=Test Signer" -out signer.csr
printf 'keyUsage=critical,digitalSignature,nonRepudiation\n' > ext.cnf
# 160-bit serial, larger than a JavaScript safe integer.
openssl x509 -req -in signer.csr -CA ca.pem -CAkey ca.key \
  -set_serial 0x7a3f19c0d2e4b6a8f1c3e5d7092b4d6f8a1c3e50 \
  -not_before 20260101000000Z -not_after 21260101000000Z -extfile ext.cnf -out signer.pem 2>/dev/null

export PASS=secret
pfx() { openssl pkcs12 -export -inkey signer.key -in signer.pem -certfile ca.pem \
  -name "Signing Key" -passout env:PASS "$@"; }
mkdir -p "$out"
pfx -keypbe AES-256-CBC -certpbe AES-256-CBC -macalg sha256 -iter 2048 -out "$out/aes256.p12"
pfx -legacy -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-RC2-40 -macalg sha1 -iter 2048 -out "$out/legacy.p12"
pfx -keypbe AES-256-CBC -certpbe AES-256-CBC -pbmac1_pbkdf2 -iter 2048 -out "$out/pbmac1.p12"
openssl pkcs12 -export -inkey signer.key -in signer.pem -passout env:PASS \
  -keypbe AES-256-CBC -certpbe AES-256-CBC -macalg sha256 -iter 2000001 -out "$out/excessive-iterations.p12"
