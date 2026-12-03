# Deploying FileDrop on a Linux VPS

> **No root access, or the server runs HestiaCP?** Follow [DEPLOY-HESTIA.md](DEPLOY-HESTIA.md) instead.

This puts FileDrop on your own domain with HTTPS. One script does the server setup:
- Node.js
- the app, running as a service that starts again after a reboot
- Nginx
- a free SSL certificate
- a daily database backup

## What you need

- **A VPS with Ubuntu 22.04 or 24.04** (Debian 12 also works) and root or `sudo` SSH access.
  - 2 GB RAM is best. With 1 GB the script adds swap so the build fits.
  - Disk space for the files people upload: everything is stored on this disk.
- **A domain or subdomain**, for example `files.example.com`.
- **Ports 22, 80 and 443 open.** On AWS, Azure, Google Cloud or Oracle, also open them in the provider's firewall (security group).

## Step 1: Point the domain at the server

In your domain's DNS settings, add an **A record**:

| Type | Name                                      | Value                   |
|------|-------------------------------------------|-------------------------|
| A    | `files` (or `@` for the main domain)      | your server's IP address |

If there is an **AAAA** record for the same name pointing somewhere else, remove it. DNS changes can take from a few minutes to a few hours.

## Step 2: Make the package (on your PC)

In the project folder:

```powershell
npm run package
```

This creates `filedrop-deploy.tar.gz`. It contains only the code: no `.env`, no database, no uploads.

## Step 3: Upload it and run the installer

From the same folder, in PowerShell (replace `SERVER_IP`):

```powershell
scp filedrop-deploy.tar.gz root@SERVER_IP:/root/
ssh root@SERVER_IP
```

Then, on the server (replace the domain and email):

```bash
rm -rf /root/filedrop-src && mkdir /root/filedrop-src
tar -xzf /root/filedrop-deploy.tar.gz -C /root/filedrop-src
cd /root/filedrop-src
sudo bash deploy/install.sh files.example.com you@example.com
```

The email is used twice:
- for Let's Encrypt notices about the certificate
- as the **admin login**

The script takes about 5–10 minutes. At the end it prints the address and the admin password. **Save the password.**

## Step 4: First login

1. Open `https://files.example.com` and log in with the admin email and password the script printed.
2. Change the password right away: your name (top right) → *Change password*.
3. Go to Admin → Settings. Set the site name and support email. Optionally, set up SMTP (verification emails) and Razorpay (payments).

## Updating to a new version

On your PC, run `npm run package` and upload the file again with `scp` as in step 3. Then on the server:

```bash
rm -rf /root/filedrop-src && mkdir /root/filedrop-src
tar -xzf /root/filedrop-deploy.tar.gz -C /root/filedrop-src
cd /root/filedrop-src
sudo bash deploy/install.sh
```

What an update does:
- It remembers the domain and email, so you don't type them again.
- It never touches the database, the uploaded files or `.env`.
- The site is unavailable for a minute or two while it rebuilds. Interrupted big uploads resume afterwards.
- If a database change would delete data, the script stops instead.

## Everyday commands (on the server)

| What                          | Command                                         |
|-------------------------------|-------------------------------------------------|
| Live log                      | `journalctl -u filedrop -f`                     |
| Restart the app               | `sudo systemctl restart filedrop`               |
| Is it running?                | `systemctl status filedrop`                     |
| Renew HTTPS (automatic)       | `sudo certbot renew --dry-run` to test          |

## Where your data is

| Path                          | What                                                       |
|-------------------------------|------------------------------------------------------------|
| `/opt/filedrop/db/custom.db`  | database (users, files list, links, plans, settings)        |
| `/opt/filedrop/db/.jwt-secret`| login secret. Keep it private; deleting it logs everyone out |
| `/opt/filedrop/uploads/`      | the uploaded files                                          |
| `/opt/filedrop/.env`          | server settings (domain, first admin)                       |
| `/var/backups/filedrop/`      | daily database backups, kept 14 days                        |

The daily backup covers only the database. **Uploaded files are not backed up.** Copy `/opt/filedrop/uploads` to other storage regularly, or turn on your VPS provider's snapshots.

## If something goes wrong

- **"Could not get the HTTPS certificate"**:
  - The DNS A record does not point to this server yet, or ports 80/443 are closed.
  - Check with `ping files.example.com` and wait if needed. Then run `sudo certbot --nginx -d files.example.com --redirect`.
- **The build stops with "Killed"**:
  - The server ran out of memory.
  - Use a server with 2 GB RAM, or check that swap is on (`free -h`).
- **The app did not start**:
  - Run `journalctl -u filedrop -n 50 --no-pager` and look at the last error.
- **Uploads fail with "413"**:
  - Another proxy or CDN in front of the server (for example Cloudflare) limits the request size.
  - The app sends 8 MB chunks, which fit Cloudflare's free plan (100 MB).
