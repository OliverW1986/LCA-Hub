# Set up the chapter portal on Ubuntu Server

These instructions take you from a prepared Ubuntu Server 24.04 installation to a two-administrator pilot. Run the terminal commands on the **house server**, either at its keyboard or over SSH. Use your own browser for Google, Microsoft, Cloudflare, and the portal. Replace example values such as `chapter.example.org`, `ADMIN_EMAIL`, and `YOUR_REPOSITORY_URL` before running the relevant command.

## 1. Understand what you are installing

| Term | What it means here |
|---|---|
| Docker image | A packaged copy of an application. The portal, PostgreSQL, and the other tools each use an image. |
| Container | A running copy of an image. You can restart the portal container while keeping the chapter database and files on disk. |
| Docker Compose | Starts the containers together and gives them an internal network. This repository’s `infra/bin/compose` wrapper loads both Compose files and the protected settings file. Use that wrapper for all chapter stack commands. |
| Supabase | The group of services on your own server that handles PostgreSQL records, OAuth sign-in, and private file storage. You do not need to create a project on supabase.com or buy a Supabase subscription. |
| Migration | A versioned SQL file that creates or updates tables, permissions, and functions. The chapter migration script records applied files and skips them on later runs. |
| Cloudflare Tunnel | The connector that makes the portal reachable at its HTTPS hostname. The portal and Supabase containers have no published host ports. |

Before starting, get access to the source repository, a chapter-controlled domain using Cloudflare, Google Cloud and Microsoft Entra accounts that can create OAuth applications, and a chapter password vault. Identify the two people who will administer the portal. Microsoft tenant restrictions can prevent students from using an app that the university has not approved, so include a real Missouri S&T account in the pilot.

## 2. Verify where the data will live

Use the Ubuntu SSD for Docker and the database. The two HDDs need separate persistent mounts. The backup drive should be LUKS-encrypted. Have the person who installed Ubuntu prepare the disks and configure them to mount after a reboot. They need to identify each disk by its model, serial number, or UUID before any formatting. Store the backup disk’s unlock and recovery information in the chapter vault.

Run these checks before creating any data directories:

```bash
lsblk -o NAME,SIZE,MODEL,SERIAL,FSTYPE,MOUNTPOINTS
mountpoint /srv/lca-attachments
mountpoint /srv/lca-backup
findmnt -T /
df -h / /srv/lca-attachments /srv/lca-backup
```

Both `mountpoint` commands should say the directory **is a mountpoint**. Check that the two paths are backed by separate HDDs and that `/` is on the SSD. If either path is missing or resolves to the SSD, complete disk setup before continuing. Creating a directory at an unmounted path can put attachments or backups on the wrong disk.

```bash
sudo mkdir -p /srv/lca-attachments/files /srv/lca-db/postgres
sudo install -d -m 0700 /etc/lca
```

The storage container writes under `/srv/lca-attachments/files`. The backup service writes under `/srv/lca-backup`. The mountpoint directories themselves should have no `files` or `staging` children when the drives are unmounted.

## 3. Install Docker and download the chapter source

On a fresh Ubuntu 24.04 system, add Docker’s Ubuntu package repository and install Docker Engine with the Compose plugin. If Docker is already installed and hosts other applications, check the existing installation before changing packages. [Docker’s Ubuntu installation guide](https://docs.docker.com/engine/install/ubuntu/)

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git openssl rsync restic mailutils
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF_DOCKER
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: noble
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF_DOCKER

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker compose version
sudo docker run --rm hello-world
```

The Compose version should be 2.40 or newer. The test container should print `Hello from Docker!` and exit. Throughout this guide, `sudo` lets your Ubuntu administrator account operate Docker and read the protected deployment settings.

Clone the chapter’s repository to a directory you own, select the release you plan to deploy, then copy that checkout to `/opt/lca`. Use your existing GitHub login or SSH key to fetch a private repository.

```bash
git clone YOUR_REPOSITORY_URL "$HOME/lca-source"
cd "$HOME/lca-source"
git log -1 --oneline
# If using a published release, check out the matching tag before copying the files.
sudo mkdir -p /opt/lca
sudo rsync -a --exclude='.git' --exclude='.env*' --exclude='node_modules' --exclude='.next' --exclude='infra/vendor' ./ /opt/lca/
cd /opt/lca
test -x infra/bin/compose && test -f infra/compose.yml && echo "Chapter source is ready"
```

If the source is available only as a local folder, transfer that folder to the server and copy it to `/opt/lca` with the same exclusions. The commands in later sections assume `cd /opt/lca`.

## 4. Generate the Supabase settings once

Download the Supabase Docker files pinned by this repository. The upstream key generators create the database password and signing keys. They also enable asymmetric key settings in the Supabase Compose file. The commands below run the generators in a temporary, private directory, then install the generated environment file and updated vendor Compose file. The second generator can use Docker for Node.js, so Node.js does not need to be installed separately on the server. [Supabase Docker setup](https://supabase.com/docs/guides/self-hosting/docker) · [Supabase signing keys](https://supabase.com/docs/guides/self-hosting/self-hosted-auth-keys)

Run this block for a **new deployment only**. If `/etc/lca/compose.env` already exists, keep it. Replacing it after PostgreSQL has been initialized can invalidate credentials and sessions.

```bash
cd /opt/lca
sudo infra/bin/vendor-supabase
sudo bash <<'EOF_KEYS'
set -euo pipefail
umask 077
test ! -e /etc/lca/compose.env || { echo "Existing configuration preserved"; exit 1; }
vendor="/opt/lca/infra/vendor/supabase-$(cat /opt/lca/infra/supabase.revision)"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp "$vendor/.env.example" "$work/.env"
cp "$vendor/docker-compose.yml" "$work/docker-compose.yml"
cp -R "$vendor/utils" "$work/utils"
cd "$work"
sh utils/generate-keys.sh --update-env >/dev/null
sh utils/add-new-auth-keys.sh --update-env >/dev/null
grep -q '^[[:space:]]*GOTRUE_JWT_KEYS:' docker-compose.yml
grep -q '^[[:space:]]*JWT_JWKS:' docker-compose.yml
install -m 0644 docker-compose.yml "$vendor/docker-compose.yml"
install -m 0600 .env /etc/lca/compose.env
echo "Installed /etc/lca/compose.env"
EOF_KEYS
```

The last line should confirm the settings file was installed. Its contents include credentials. Edit it with `sudoedit /etc/lca/compose.env` and keep it out of Git, chat messages, and screenshots.

### Choose the portal image

- **First deployment from source** — Run `sudo docker build -t lca-chapter:pilot /opt/lca` and set `LCA_APP_IMAGE=lca-chapter:pilot`. This builds the checkout you copied. The first build can take several minutes.
- **Published GitHub release** — Use the full `ghcr.io/organization/repository@sha256:…` reference from a passing tagged release. For a private image, run `sudo docker login ghcr.io -u YOUR_GITHUB_USERNAME` and enter a classic GitHub token with `read:packages` when prompted for the password. Verify access with `sudo docker pull YOUR_FULL_IMAGE_REFERENCE`. The image and source checkout should be from the same release. [GitHub Container Registry authentication](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)

## 5. Set up Google, Microsoft, and Cloudflare

Choose one hostname, for example `chapter.example.org`. Use `https://` and the same spelling everywhere. There are two sign-in callbacks. You enter **`/auth/v1/callback` in Google and Microsoft** because Supabase receives the provider response. The app receives the result at **`/auth/callback`**, which goes in the deployment settings.

### Google sign-in

1. In Google Cloud Console, create or select the chapter’s project. In **Google Auth Platform**, configure the app name, support contact, and audience. If the app is in testing mode, add the Google addresses that will sign in during the pilot as test users.
2. Under **Clients**, create a **Web application** client. Set the authorized redirect URI to `https://chapter.example.org/auth/v1/callback` using your hostname.
3. Copy the client ID and client secret to `GOOGLE_LOGIN_CLIENT_ID` and `GOOGLE_LOGIN_CLIENT_SECRET` in `/etc/lca/compose.env`. [Supabase’s Google provider instructions](https://supabase.com/docs/guides/self-hosting/self-hosted-oauth)

### Microsoft sign-in

1. In **Microsoft Entra ID → App registrations**, select **New registration**. For an app that accepts eligible accounts from multiple organizations and personal Microsoft accounts, choose the corresponding supported account type and leave `AZURE_LOGIN_URL` set to the `common` URL below. If the chapter registers a university-only app, use the approved university tenant ID in that URL.
2. Add a **Web** redirect URI of `https://chapter.example.org/auth/v1/callback`. Copy the **Application (client) ID** to `AZURE_LOGIN_CLIENT_ID`.
3. In **Certificates & secrets**, create a client secret and copy its **Value** to `AZURE_LOGIN_CLIENT_SECRET`. Save its expiry date in the chapter vault.
4. Follow Supabase’s Microsoft instructions to configure the `xms_edov` and email claims. The portal checks the verified address against the invitation. If the university requires consent or approval, resolve that with the university tenant administrator before the pilot. [Supabase’s Microsoft and verified-email guidance](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure)

### Cloudflare Tunnel

1. In Cloudflare, go to **Networking → Tunnels** and create a remotely managed tunnel for the chapter. Copy its tunnel token to `LCA_TUNNEL_TOKEN`. Compose runs the connector when you start the chapter stack.
2. Under the tunnel’s **Routes**, add a **Published application**. Set the hostname to the chapter hostname and the service URL to `http://ingress:8080`. If the form separates service type and address, select **HTTP** and enter `ingress:8080`. The connector and `ingress` run on the same Docker network.
3. In the domain’s cache rules, add a rule matching the chapter hostname and set its cache eligibility to **Bypass cache**. Keep the tunnel route scoped to the chapter hostname. The tunnel uses outbound connectivity, so leave router port forwarding disabled. [Cloudflare Tunnel setup](https://developers.cloudflare.com/tunnel/get-started/) · [Tunnel token handling](https://developers.cloudflare.com/tunnel/reference/tunnel-tokens/)

### Finish the settings file

Edit existing settings in place and add missing chapter settings once. Use a hostname without a trailing slash. Keep all generated key and password lines. The app uses admin-generated invitation links. `DISABLE_SIGNUP=false` allows Supabase to create OAuth identities, and the database invitation hook checks who is eligible. The Compose override disables email, phone, and anonymous signup.

```dotenv
APP_ORIGIN=https://chapter.example.org
SITE_URL=https://chapter.example.org
SUPABASE_PUBLIC_URL=https://chapter.example.org
API_EXTERNAL_URL=https://chapter.example.org/auth/v1
ADDITIONAL_REDIRECT_URLS=https://chapter.example.org/auth/callback
DISABLE_SIGNUP=false
ENABLE_EMAIL_SIGNUP=false

LCA_APP_IMAGE=lca-chapter:pilot
LCA_TUNNEL_TOKEN=YOUR_TUNNEL_TOKEN
GOOGLE_LOGIN_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID
GOOGLE_LOGIN_CLIENT_SECRET=YOUR_GOOGLE_CLIENT_SECRET
AZURE_LOGIN_CLIENT_ID=YOUR_MICROSOFT_CLIENT_ID
AZURE_LOGIN_CLIENT_SECRET=YOUR_MICROSOFT_SECRET_VALUE
AZURE_LOGIN_URL=https://login.microsoftonline.com/common
```

Google Sheets and Forms consent and web push can be configured after the main portal works. See [Optional services](#optional-services).

## 6. Start Supabase, apply the migrations, and start the portal

```bash
cd /opt/lca
sudo infra/bin/compose config --quiet
sudo infra/bin/compose up -d --wait db auth rest storage api-gw
sudo infra/bin/compose ps
sudo infra/bin/migrate
```

`config --quiet` should exit without an error. The first start downloads the container images and initializes PostgreSQL. `ps` should show the database, Auth, REST, Storage, and gateway services running. The migration command should finish without an SQL error. To check the migration ledger and confirm the site can be started, run:

```bash
sudo infra/bin/compose exec -T db psql -X -U postgres -d postgres \
  -c 'select name from chapter_migrations.applied order by name'
```

Create a password for the scheduled worker, the small process that dispatches reminders and materializes recurring duties. Generate a URL-safe password in a private terminal with `openssl rand -hex 32` and store it in the chapter vault. Run:

```bash
sudo infra/bin/compose exec db psql -U postgres -d postgres
```

At the `postgres=#` prompt, type `\password chapter_worker`, enter the generated password twice, and type `\q` to return to the Ubuntu shell. Add this line to `/etc/lca/compose.env`, using the same password in place of `WORKER_PASSWORD`:

```dotenv
CHAPTER_WORKER_URL=postgres://chapter_worker:WORKER_PASSWORD@db:5432/postgres
```

Start the portal, its internal web proxy, and the tunnel. Test the worker manually once.

```bash
sudo infra/bin/compose up -d --wait
sudo infra/bin/compose ps
sudo infra/bin/compose run --rm -T worker
curl -fsS https://chapter.example.org/api/health
```

The worker normally exits after one run. The health URL should return `{"status":"ok"}`. Open the hostname in a browser. You should see the chapter sign-in screen.

## 7. Enroll the first two administrators

1. Run `sudo infra/bin/bootstrap-invite ADMIN_EMAIL` using the verified Google or Microsoft address of the first custodian. The command prints a one-time invitation code.
2. Open the chapter portal and enter the generated invitation code after signing in. Follow the sign-in flow with that exact address, enter your display name, and enroll a TOTP authenticator when prompted. Sign-in and invitation acceptance should take place in the same browser.
3. Open **Administration**, create a second invitation with the **Administrator** role, and share it directly with the second custodian. Ask them to activate their account and set up their own authenticator. Invitation links expire after seven days.
4. Test both providers with real pilot accounts, plus one uninvited address. Confirm the uninvited address cannot enter the portal. Test again after suspending a disposable pilot account.

## 8. Enable backups, monitoring, and automatic startup

Set up local and off-site repositories and configure the alert recipient using [Backup and recovery](recovery.md). Test that `mail` on the host can deliver a test message to the custodian. Then install the included systemd units, which start the stack at boot and run jobs and backups on a schedule.

```bash
cd /opt/lca
sudo install -m 0644 infra/systemd/lca-* /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now lca-stack.service lca-jobs.timer lca-backup.timer lca-health.timer
sudo systemctl start lca-backup.service
sudo systemctl start lca-health.service
sudo systemctl list-timers 'lca-*'
sudo journalctl -u lca-backup.service -u lca-health.service -n 50 --no-pager
```

Run the first backup in a maintenance window. It briefly pauses app writes while matching database data to files. Check the local and off-site snapshots and run an isolated restore drill before adding the full membership. Use the [pilot checklist](officer-handoff.md) to record the sign-in, attendance, private-file, mobile, and load-test results.

## Optional services

- **Google Workspace transfers.** Create a separate Google OAuth web client with `https://chapter.example.org/api/google/callback`. Enable the Google Sheets, Forms, Drive, and Picker APIs and configure the OAuth consent screen for the intended officers. Set `GOOGLE_TRANSFER_CLIENT_ID` and `GOOGLE_TRANSFER_CLIENT_SECRET`. Generate the value for `GOOGLE_TRANSFER_COOKIE_KEY` with `openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n'`. Set `GOOGLE_PICKER_API_KEY` to a browser key restricted to the appropriate Picker referrers and `GOOGLE_PICKER_APP_ID` to the numeric Cloud project number from the same Google project. Use **Officer Dashboard → Google Workspace** to test a small transfer. [Google Picker setup](https://developers.google.com/workspace/drive/picker/guides/web-picker)
- **Web push.** On a computer with Node.js and npm, run `npx web-push generate-vapid-keys` from the chapter source checkout. In the server settings file, set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT=mailto:your-custodian@example.org`. Recreate the app with `sudo infra/bin/compose up -d --wait app`. The next worker run picks up the keys. Enable push from **Settings** on a pilot device. On iPhone and iPad, first install the portal on the Home Screen and open the installed app. [WebKit’s Web Push guide](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## Troubleshooting and routine operations

| Symptom | First check |
|---|---|
| Docker reports permission denied | Run the chapter wrapper with `sudo` and check `sudo systemctl status docker`. |
| Compose reports an undefined variable or an invalid image reference | Open `/etc/lca/compose.env` with `sudoedit`. Check for empty required values and leftover placeholders. Run `config --quiet` again. |
| A service is unhealthy | Run `sudo infra/bin/compose ps` and `sudo infra/bin/compose logs --tail=50 SERVICE`. Use service names such as `db`, `storage`, `auth`, or `app`. Redact private values before sharing logs. |
| Cloudflare shows a tunnel error or a 502 | Look at `sudo infra/bin/compose logs --tail=50 tunnel ingress app`. Verify the route goes to `http://ingress:8080` and the portal is healthy. |
| Google or Microsoft reports a redirect mismatch | Check that the registered web redirect is exactly the public host plus `/auth/v1/callback`. Check `ADDITIONAL_REDIRECT_URLS` for the separate `/auth/callback` app route. |
| Sign-in works but invitation redemption fails | Check the invited provider’s verified email, the token’s expiry, and whether the invite was replaced or revoked. For Microsoft, check the email claims and tenant settings. |
| An attachment upload fails | Check `mountpoint /srv/lca-attachments` and `sudo infra/bin/compose logs --tail=50 storage`. A valid pilot file is a JPEG, PNG, WebP, or PDF up to 10 MiB. Check the bind directory ownership against the storage container’s user if the log shows a filesystem permission error. |
| Reminders or backups stop | Run `sudo systemctl list-timers 'lca-*'` and check `sudo journalctl -u lca-jobs.service -u lca-backup.service -n 50 --no-pager`. |

To stop and later restart the configured stack, use `sudo systemctl stop lca-stack` and `sudo systemctl start lca-stack`. For a one-service restart, use `sudo infra/bin/compose restart app`. After editing environment values, use `sudo infra/bin/compose up -d --wait` to recreate affected containers. Avoid reset commands and `down --volumes` on the chapter server, because they can remove retained configuration or data.

Before an upgrade, back up the stack and record the current app image and Supabase revision. Check out the new release, schedule a maintenance window, bring up its pinned platform revision, apply migrations, and promote the matching app image. If the pinned vendor tree has been replaced, preserve the existing signing keys and enable the vendor key settings described in [Backup and recovery](recovery.md#isolated-restore-drill). Verify sign-in, a privileged write, a private download, and worker execution. Use the tested recovery procedure if the previous image cannot run against the upgraded database.

## Email signup and administrator approval

Apply the access-requests migration and deploy the matching app before enabling password login. In the protected Compose environment, configure a working SMTP sender with `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_ADMIN_EMAIL`, and `SMTP_SENDER_NAME`. Set `LCA_EMAIL_AUTH_ENABLED=true` and `LCA_EMAIL_SIGNUP_ENABLED=true`, and check that local Compose overrides do not disable the email provider. Keep mail autoconfirmation disabled. Recreate Auth and the app with the same Compose files and override used for the running deployment. Keep the Auth API behind the existing Ingress allowlist. The confirmation and recovery templates link back to the configured app origin.

Check email delivery and verify an applicant has no chapter access before an administrator approves the request. Setting `LCA_EMAIL_SIGNUP_ENABLED=false` in the app pauses new requests made through registration while retaining sign-in and recovery for existing password accounts. If rotating SMTP credentials, rerun the confirmation and recovery checks before relying on the new sender.

New invitations are six-character codes. Send the code separately to the invited email address and direct the recipient to sign in with Google or Microsoft. The bootstrap command also generates a code after this migration. Previously issued links remain eligible until they expire.
