# Public test deployment

This deployment keeps ChemMind, PostgreSQL, pgvector and Ollama on loopback. BaoTa
Nginx is the only public boundary and proxies your chosen HTTPS hostname
to `127.0.0.1:4173`.

Configure the [first administrator](../../docs/local-setup.md#first-administrator)
and verify local startup first. Set `CHEMMIND_PUBLIC_URL` in `.env` to the
HTTPS origin used for email links. From the repository root, run as the
ChemMind service user. Replace both documentation examples below; the script
checks that the hostname resolves to exactly the specified IPv4 address.

```bash
export AUTO_R_PUBLIC_DOMAIN=chem.example.org
export AUTO_R_PUBLIC_IPV4=192.0.2.10
./deploy/public/deploy-auto-r-public.sh
```

The script requires an interactive strong login password when no custom password
hash exists. Plaintext is never written. It then asks for `sudo` only to install
the isolated Nginx vhost, its `/www/wwwroot` ACME webroot and a narrow reload rule, issues an ECDSA certificate
through the official `acme.sh` client in HTTP webroot mode, and verifies the
public HTTPS endpoint. The installed `acme.sh` cron job renews the certificate;
its stored reload hook can only test and reload the root-owned Nginx config.

The public boundary includes HTTPS redirect, HSTS, defensive response headers,
a 30 MiB upload limit, 15-minute research request timeouts and per-IP login rate
limiting. It does not expose ports 4173, 54329, 54330 or 11434.

## Shared Linux Python runtime

Use the shared `autoresearch` environment (Python 3.11) for
document parsing, OCR, molecular inference and XLSX preview. CPU PyTorch and
Torchvision use the official CPU wheels; the remaining pinned runtime packages
are in `requirements-python-runtime.txt`. Do not create per-feature environments.

Public models live under `runtime/models`, separately from Python. The
`sync-runtime-models.py inventory` command records only the explicitly listed
public models and their hashes; `download` verifies each downloaded file against
that manifest. It does not copy credentials, papers or private project data.

After reviewing the paths and preparing OCR fixtures, set `OCR_VALIDATION_DIR`
to a private local directory containing your fixture manifest. Run:

```bash
node deploy/public/configure-python-runtime.mjs --apply
node --env-file-if-exists=.env deploy/public/validate-ocr-runtime.mjs \
  "${OCR_VALIDATION_DIR:?}/ocr-fixtures/manifest.json" \
  "$OCR_VALIDATION_DIR/ocr-deployment.json"
```

The first command backs up `.env`, changes only Python/model paths and the
document-structure flag, and verifies unrelated values are preserved. The second
creates a clearly named runtime-validation Program/Project with two derived OCR
fixtures and activates only the exact passing runtime profile. It does not
approve OCR as scientific evidence. Verify idle task queues before restarting
`auto-r.service`; then recheck public HTTPS, runtime readiness and API-setting
preservation. Existing research records and original PDFs must remain intact.
