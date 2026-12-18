# Backup and recovery

## Backup configuration

Initialize a local restic repository on the encrypted backup HDD. Store the local and off-site repository passwords independently in the chapter vault. Initialize a second repository on chapter-controlled off-site object storage. Restrict its credentials to the backup prefix and preserve a recovery copy of them outside the house.

Place the following configuration in root-owned `/etc/lca/backup.env` with mode 0600. Add the credentials for the off-site backend as required by restic. Put `LCA_ALERT_EMAIL` in `/etc/lca/alerts.env` and test the host mail relay.

```dotenv
RESTIC_REPOSITORY=/srv/lca-backup/repository
RESTIC_PASSWORD_FILE=/etc/lca/restic-local.password
LCA_OFFSITE_REPOSITORY=s3:https://object-store.example.org/lca-backup
LCA_OFFSITE_PASSWORD_FILE=/etc/lca/restic-remote.password
```

### Create the repositories and check that they open

A restic *repository* is a destination that stores encrypted snapshots. The first command below creates the local repository. Run it once, on a mounted backup HDD. Supply a password when prompted and store that same password as a single line in the root-only file used by the scheduled backup.

```bash
mountpoint -q /srv/lca-backup && sudo restic -r /srv/lca-backup/repository init
sudo test -e /etc/lca/restic-local.password || sudo install -m 0600 /dev/null /etc/lca/restic-local.password
sudoedit /etc/lca/restic-local.password
sudo restic -r /srv/lca-backup/repository \
  --password-file /etc/lca/restic-local.password snapshots
```

An empty snapshot list is expected before the first backup. If you receive a wrong-password error, check the contents of the password file privately. The password-file command preserves an existing file.

For the off-site copy, have the chapter create a bucket or backup prefix with its storage provider. Use a different restic password and save it in `/etc/lca/restic-remote.password`. Use `sudoedit` to put the repository settings and provider access credentials in `/etc/lca/backup.env`, then set the file permissions to `0600`. For an S3-compatible provider, the access variables are typically `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. Initialize the **new** off-site repository using the same settings the timer will use:

```bash
sudo systemd-run --wait --pipe --collect -p EnvironmentFile=/etc/lca/backup.env \
  /usr/bin/bash -c 'restic -r "$LCA_OFFSITE_REPOSITORY" --password-file "$LCA_OFFSITE_PASSWORD_FILE" init'
```

For an existing repository, run `snapshots` in place of `init`. After the first successful chapter backup, use that same command with `snapshots` to confirm the off-site copy exists. The house server also needs access to the current production image and the pinned Supabase revision recorded by the backup. [Restic repository setup](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html)

The timer first stages attachments onto the encrypted backup disk while the app runs. The script takes an exclusive maintenance lock, pauses the app and database writers, runs a final file sync, captures the database and configuration, and resumes services before creating and copying the encrypted restic snapshot. The backup contains database rows, Auth state, Storage metadata and objects, role definitions, PostgreSQL's configuration-key volume, the pinned revision, and the protected deployment environment. Local and remote retention keep seven daily and four weekly snapshots. Keep a separate record of repository URLs, credentials, DNS and OAuth ownership, LUKS recovery material, and host setup outside the machine.

## Isolated restore drill

1. Provision a replacement host or isolated VM. Use a separate test hostname and separate database and file mounts. Keep the production tunnel disconnected on the restore machine. Retrieve the release and pinned vendor revision recorded in the snapshot. Run `restic check`, then restore the selected snapshot into a protected scratch directory with `restic restore SNAPSHOT --target RESTORE_DIR`.
2. Copy the recovered environment into the custodian-only configuration directory. Keep the signing and storage settings from that snapshot. Update the application host and OAuth redirect settings for the drill. Disable push and outbound notifications. Install the matching platform revision and start only the database first. Prepare a `chapter_worker` role in the fresh cluster before restoring. Compare recorded role definitions for any extra chapter roles and recreate those before restoring. PostgreSQL system and Supabase service roles come from the matching upstream initialization.
   If you are starting with a fresh copy of the pinned vendor files, re-enable the signing-key settings without generating new keys. After `sudo infra/bin/vendor-supabase`, edit the vendor file at `infra/vendor/supabase-<revision>/docker-compose.yml`. Under **auth → environment**, uncomment `GOTRUE_JWT_KEYS`. Under **storage → environment**, uncomment `JWT_JWKS`. The pinned gateway and REST configuration already read the relevant settings from the environment. Run `sudo infra/bin/compose config --quiet` before starting services. Preserve the backed-up keys in `/etc/lca/compose.env`.

3. Restore the normalized PostgreSQL archive into the isolated cluster from `template1`. The archive carries the database definition and data. **The following command replaces the restore target’s `postgres` database. Run it only against the isolated cluster selected for recovery.**

   ```sh
   infra/bin/compose exec -T db pg_restore -U postgres -d template1 --clean --if-exists --create --exit-on-error < RESTORED_STAGING/pg.dump
   ```

4. Restore the PostgreSQL configuration-key volume from `postgres-config.tar` and copy the captured `storage/` tree to the new Storage bind mount, preserving ownership. Compare the configured tenant and bucket names to the captured environment. Configure the worker password and start Auth, Storage, REST, and the app. Keep the production hostname and scheduled jobs isolated until validation passes.
5. Check an existing account with the drill OAuth settings, TOTP, members, an announcement, a submitted form, a table, and a private attachment. Check that a different audience cannot retrieve the attachment. Verify future jobs resume, missed jobs fail visibly, and existing notification and integration records are not duplicated. Log duration, snapshot age, missing data, and follow-up fixes.

Run the drill before launch and quarterly. The targets are at most 24 hours of data loss and four hours to restore service once replacement hardware is ready. Record the measured results. If the host or secrets are suspected compromised, rotate tunnel, database, OAuth, signing, and push credentials after restoring, and test sign-in again before reopening.
