# Try the chapter portal on your computer

Use the fictional preview to see the layout. Use a local Supabase stack when you want to test invitations, sign-in, and other features that save data. The [house server guide](deployment.md) covers the separate production deployment.

## Option A. Preview with fictional data

1. Install Node.js **24 LTS**, which includes npm. Open a terminal in the project folder, where `package.json` is located.
2. Check the tools and install the project dependencies:

   ```bash
   node --version
   npm --version
   npm ci
   ```

3. Create a file called `.env.local` in the project folder. Put these lines in it:

   ```dotenv
   CHAPTER_PREVIEW=1
   SUPABASE_URL=
   SUPABASE_KEY=
   ```

4. Run `npm run dev -- --hostname 127.0.0.1`. Leave the terminal open and visit [localhost:3000](http://localhost:3000) in your browser. The fictional dashboard should open. Press **Ctrl+C** in the terminal to stop it.

The preview is read-only and uses fictional data. You can run it without Docker, a Supabase account, or Google and Microsoft credentials. If port 3000 is busy, stop the other local app or add `--port 3001` to the command and open port 3001 in the browser.

## Option B. Test with a local database and sign-in

Use a trusted computer and test data. Start Docker Desktop or Docker Engine, and check that `docker info` can reach Docker. These commands use the Supabase CLI through `npx`. The repository already contains the CLI configuration in `supabase/config.toml`. [Supabase CLI setup](https://supabase.com/docs/guides/local-development/cli/getting-started)

### Set up development OAuth clients

Create separate test web OAuth clients for Google and Microsoft. Use `http://localhost:54321/auth/v1/callback` as the Web redirect URI in both registrations. For Google testing mode, add your test Google account to the consent screen. For Microsoft, configure the verified email claims as described in the [house server guide](deployment.md#microsoft-sign-in).

In your local copy of `supabase/config.toml`, add `external_url = "http://localhost:54321"` under the existing `[api]` section so the provider redirect uses the same host in both registrations. The app’s own callback already appears under `additional_redirect_urls`. [Supabase’s local Microsoft OAuth configuration](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure#local-development-with-azure-oauth)

Create or edit a file named `.env` in the project folder. The CLI uses the provider values below when it starts. Use the test client IDs and secrets in place of the placeholders. Keep this file local.

```dotenv
SUPABASE_AUTH_GOOGLE_CLIENT_ID=YOUR_TEST_GOOGLE_CLIENT_ID
SUPABASE_AUTH_GOOGLE_SECRET=YOUR_TEST_GOOGLE_CLIENT_SECRET
SUPABASE_AUTH_AZURE_CLIENT_ID=YOUR_TEST_MICROSOFT_CLIENT_ID
SUPABASE_AUTH_AZURE_SECRET=YOUR_TEST_MICROSOFT_SECRET_VALUE
```

### Start the local stack and the app

```bash
npx supabase start
npx supabase status
```

The first run downloads images and applies the repository migrations to a new local database. The status command shows the API URL and keys. Copy the **Publishable** key, or the **anon** key if your CLI displays that instead. Put it into `.env.local` along with the following values, replacing the preview settings. Keep secret and service-role keys out of the app configuration.

```dotenv
CHAPTER_PREVIEW=0
APP_ORIGIN=http://localhost:3000
SUPABASE_URL=http://localhost:54321
SUPABASE_KEY=YOUR_LOCAL_PUBLISHABLE_OR_ANON_KEY
```

Keep port 3000 for the real sign-in flow so it matches the callback configuration. Start the app with `npm run dev -- --hostname 127.0.0.1`. Check [localhost:3000/api/health](http://localhost:3000/api/health). It should display `{"status":"ok"}`.

### Create the first local invitation

Run `docker ps --format '{{.Names}}'` and find the local PostgreSQL container. With the default project ID it is usually `supabase_db_lca-chapter`. Paste the block below into a second terminal, substituting your container name and a verified test email. It creates an administrator invitation only if the local database has no active administrator.

```bash
docker exec -i supabase_db_lca-chapter psql -X -qAt -U postgres -d postgres \
  -v ON_ERROR_STOP=1 -v email='YOUR_TEST_EMAIL' <<'SQL'
with invitation as (
  select encode(extensions.gen_random_bytes(32),'hex') as token
  where not exists (
    select 1 from public.members m join public.member_roles r on r.member_id=m.id
    where r.role_id='admin' and m.status='active'
  )
), saved as (
  insert into public.invitations(email,token_hash,role_id,expires_at)
  select lower(:'email'),extensions.digest(token,'sha256'),'admin',now()+interval '7 days'
  from invitation returning id
)
select token from invitation,saved;
SQL
```

Copy the token and open `http://localhost:3000/invite?token=TOKEN`. Sign in with the address you invited, enter your display name, and enroll an authenticator. Use the local portal’s **Administration** page to add more test accounts.

When finished, press **Ctrl+C** in the app terminal and run `npx supabase stop` in the project folder. You can start the stack again with `npx supabase start`. If a migration is missing on a reused test stack, use `npx supabase migration up`. Reserve `npx supabase db reset` for a disposable local database because it rebuilds the database from the migrations and erases local test records.
