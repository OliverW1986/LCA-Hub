# Mobile push rollout

1. Stage a stable VAPID key pair in the protected deployment environment. Use the same pair for the app and scheduled worker. Pass only the public key to the app. Configure a VAPID subject with a chapter contact address or HTTPS URL. Check that the worker connects with the restricted chapter worker database role.
2. Build and deploy the mobile opt-in change. Recreate the app with the public VAPID key. On the test host, run `sudo /opt/lca/infra/bin/deploy-test-app`. It applies the test Compose override and reloads the app container.
3. Install the minute-based scheduled job. Verify one worker run and check the timer's last trigger. Turn on push on one device and publish an announcement to an audience containing only the pilot member.
4. Confirm one generic notification arrives while the app is in the background. Tapping it should open the inbox. Disable push on the device and confirm it receives no push for an additional targeted announcement. Run the pilot on both Android and an iPhone or iPad. On iOS, add the portal to the Home Screen and open it there before tapping **Enable push**.

## Test server scheduler

Install the existing timer and create a test-specific service at `/etc/systemd/system/lca-jobs.service`. The test stack already runs through Compose, so the test service depends on Docker itself. Leave the production units in the workspace as provided.

```ini
[Unit]
Description=Process Lambda Chi Alpha test scheduled work
Requires=docker.service
After=docker.service

[Service]
Type=oneshot
Environment=CHAPTER_COMPOSE_OVERRIDE=/etc/lca/compose.test.yml
ExecStart=/opt/lca/infra/bin/jobs
TimeoutStartSec=100
```

Sync the updated Compose wrapper into `/opt/lca` before installing this service. Run `sudo systemctl daemon-reload`, `sudo systemctl start lca-jobs.service`, and then `sudo systemctl enable --now lca-jobs.timer`. Check the job with `sudo journalctl -u lca-jobs.service -n 25` and confirm that `systemctl list-timers lca-jobs.timer` shows it scheduled. The production service uses its existing deployment configuration.
