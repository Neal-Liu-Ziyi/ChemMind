# Public test deployment

This deployment keeps Auto R, PostgreSQL, pgvector and Ollama on loopback. BaoTa
Nginx is the only public boundary and proxies your chosen HTTPS hostname
to `127.0.0.1:4173`.

Run as the Auto R service user:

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
