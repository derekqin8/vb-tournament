# Volleyball shuffle tournament

Runs one-day volleyball tournaments where individuals are reshuffled into new teams every match. See [docs/SPEC.md](docs/SPEC.md) for the rules and design.

## Run it locally

```
npm install
npm run dev
```

Open http://localhost:3000. No accounts are needed: it signs you in as a local admin and keeps its data in `.data/`. Delete that folder to start again.

## Checks

```
npm test
npm run typecheck
npm run build
```

`npm run simulate:accuracy`, `simulate:formats`, `simulate:mixing` and `simulate:schedule` compare tournament formats.

## Put it online

`YOUR-SITE` below is your Vercel address, such as `my-site.vercel.app`.

1. **Database.** Create a [Supabase](https://supabase.com/dashboard) project and save its database password. In the SQL Editor, run the contents of `supabase/migrations/0001_init.sql`.
2. **Google sign-in, in Google.** In the [Google Auth Platform](https://console.cloud.google.com/auth/overview), set up the app with an External audience. Then create an OAuth client of type "Web application":
   - Authorized JavaScript origin: `https://YOUR-SITE`
   - Authorized redirect URI: the callback URL shown on Supabase's Google provider page, like `https://PROJECT-REF.supabase.co/auth/v1/callback`

   While the app is in testing, only the test users you list under Audience can sign in. Add every admin and helper there, or publish the app.
3. **Google sign-in, in Supabase.** Under Authentication > Sign In / Providers > Google, turn it on and paste in the client ID and secret from Google. Under Authentication > URL Configuration, set the Site URL to `https://YOUR-SITE` and add `https://YOUR-SITE/auth/callback` to the redirect URLs.
4. **Vercel.** Import this repository, then add the four variables from `.env.example` under Settings > Environment Variables, for Production. If the database password has special characters, percent-encode them in `DATABASE_URL`.
5. **Redeploy.** Variables only apply to new deployments.

Supabase pauses free projects that go unused, so open the site a day or two before an event to check that it's running.

## Where things are

- `src/engine`: draws, ratings, pools and standings
- `src/tournament`: what each admin action does
- `src/server`: database and sign-in
- `src/app`, `src/components`: screens
- `src/sim`: simulations
