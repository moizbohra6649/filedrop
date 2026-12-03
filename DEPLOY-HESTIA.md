# Deploying FileDrop on a HestiaCP server without root

Use this guide when the server runs the **Hestia Control Panel** and your SSH user has **no root or `sudo`**. FileDrop then runs as your own user. Only one step needs the server admin: a one-time Nginx template that sends your domain to the app.

Do not run `deploy/install.sh` on a Hestia server. It needs root and would clash with Hestia's Nginx.

## How it fits together

```
visitor ──HTTPS──▶ Hestia's Nginx (your domain, Let's Encrypt) ──▶ FileDrop on 127.0.0.1:3210 (your user)
```

- **The app:** lives in `~/filedrop` and listens on port 3210 of the server itself, so it is not reachable from outside directly.
- **Node.js:** downloaded into `~/.filedrop-node` if the server has no suitable version.
- **Keeping it running:** a cron job checks every minute and starts the app again after a crash or a reboot.

## What you need

- SSH login to the server, and a login for the Hestia panel.
- A domain, with its DNS **A record** pointing to the server's IP.
- Room in your Hestia package: about 1.5 GB of RAM free during the build, and enough **disk quota** for the uploaded files. Uploaded files count against your quota. Ask the admin to raise it if needed.

## Step 1: Add the domain in the Hestia panel

1. **Web → Add Web Domain**: enter your domain (for example `files.example.com`) and save.
2. Edit the domain. Tick **Enable SSL for this domain** and **Use Let's Encrypt to obtain SSL certificate**, then save. This only works once the DNS points to the server.

## Step 2: Upload the package

On your PC, in the project folder:

```powershell
npm run package
scp filedrop-deploy.tar.gz YOUR_USER@SERVER_IP:~/
```

Use your Hestia/SSH username. If `scp` does not work, upload `filedrop-deploy.tar.gz` with the panel's **File Manager** into your home folder instead.

## Step 3: Install (over SSH, as your user, without `sudo`)

```bash
ssh YOUR_USER@SERVER_IP
rm -rf ~/filedrop-src && mkdir ~/filedrop-src
tar -xzf ~/filedrop-deploy.tar.gz -C ~/filedrop-src
bash ~/filedrop-src/deploy/hestia/install-user.sh files.example.com you@example.com
```

- Use your real domain and email. The email becomes the admin login.
- The script takes 5–10 minutes and ends by printing the **admin password**. Save it.
- If it says port 3210 is busy, add another port at the end of the command, for example `… you@example.com 3211`. Tell the admin to use that port in the template too.

## Step 4: Keep it running (Hestia panel)

**Cron Jobs → Add Cron Job**:
- Set minute, hour, day, month and weekday all to `*`, so it runs every minute.
- Set the command to (replace `YOUR_USER`):

```
bash /home/YOUR_USER/filedrop/deploy/hestia/keepalive.sh
```

The job does nothing while the app runs, and starts it within a minute after a crash or a server reboot.

## Step 5: The admin's one-time step

Send this to the server admin (whoever has root):

> Please add a Nginx template for my FileDrop app (a Node.js app on 127.0.0.1:3210). The files are in
> `/home/YOUR_USER/filedrop/deploy/hestia/templates/`:
>
> - If the server uses **Nginx + Apache**, copy `nginx-proxy/filedrop.tpl` and `nginx-proxy/filedrop.stpl` to
>   `/usr/local/hestia/data/templates/web/nginx/`, then run
>   `v-change-web-domain-proxy-tpl YOUR_USER files.example.com filedrop`
> - If the server uses **Nginx + PHP-FPM only**, copy `nginx-php-fpm/filedrop.tpl` and `nginx-php-fpm/filedrop.stpl` to
>   `/usr/local/hestia/data/templates/web/nginx/php-fpm/`, then run
>   `v-change-web-domain-tpl YOUR_USER files.example.com filedrop`
>
> The template only forwards the domain to that port, with a 110 MB upload limit and streaming for big files.

Instead of running the command, the admin can also install the files and let you pick **filedrop** yourself. In the panel, edit the domain → **Advanced Options** → **Proxy Template** (Nginx + Apache) or **Web Template** (Nginx only).

## Step 6: First login

1. Open `https://files.example.com` and log in with the email and the printed password.
2. Change the password right away: your name (top right) → *Change password*.
3. Admin → Settings: set the site name, SMTP and Razorpay.

## Updating to a new version

Run `npm run package` on your PC and upload the new file as in step 2. Then on the server:

```bash
rm -rf ~/filedrop-src && mkdir ~/filedrop-src
tar -xzf ~/filedrop-deploy.tar.gz -C ~/filedrop-src
bash ~/filedrop-src/deploy/hestia/install-user.sh
```

The update remembers the domain, email and port. It never touches the database, uploads or `.env`, and it restarts the app.

## Everyday commands (over SSH)

| What                 | Command                                              |
|----------------------|------------------------------------------------------|
| Live log             | `tail -f ~/filedrop/logs/filedrop.log`               |
| Restart              | `bash ~/filedrop/deploy/hestia/keepalive.sh --restart` |
| Stop                 | `bash ~/filedrop/deploy/hestia/keepalive.sh --stop` (the cron job starts it again within a minute unless you remove it) |

## Where your data is

| Path                          | What                                                   |
|-------------------------------|--------------------------------------------------------|
| `~/filedrop/db/custom.db`     | database                                               |
| `~/filedrop/db/.jwt-secret`   | login secret. Keep it private                           |
| `~/filedrop/uploads/`         | the uploaded files                                     |
| `~/filedrop/.env`             | server settings (domain, first admin)                  |

Hestia's user backups include your home folder, so they cover these files. To keep backups small, add `filedrop/node_modules` and `filedrop/.next` to the panel's **Backup Exclusions** (user directory).

## If something goes wrong

- **The domain shows the Hestia default page:** the template is not active yet (step 5).
- **"502 Bad Gateway":**
  - The app is not running. Check `tail -n 50 ~/filedrop/logs/filedrop.log` and the cron job (step 4).
  - If you used another port, check that it matches the one in the template.
- **The build stops with "Killed":** not enough memory. Ask the admin for more RAM, or install on a VPS (see [DEPLOY.md](DEPLOY.md)).
- **Uploads fail with "413":** the template is not the FileDrop one (Hestia's default allows smaller uploads).
- **The admin will not add a template:** you have two other options.
  - Rent a small VPS with root and follow [DEPLOY.md](DEPLOY.md). It is the simplest option for an app that stores a lot of files.
  - Use a **Cloudflare Tunnel**: `cloudflared` runs as your user and connects your domain (managed in Cloudflare) to `http://127.0.0.1:3210`.
