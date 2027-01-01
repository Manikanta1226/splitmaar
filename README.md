# Splitmaar

Track personal expenses and split shared ones with friends, on the web and on Android.
Vue 3, Vuetify 3, Capacitor and Supabase. There is no custom backend server, and every service used here has a free plan without a credit card.

- **Groups:** split a bill equally, by exact amounts, percentages, shares or items. Several people can pay. Bills can repeat, or be in another currency.
- **Friends:** one balance per person across all groups, and one payment to settle it, by UPI or cash.
- **Quick add:** type "250 pizza yesterday", paste a bank message, or take a photo of the bill.
- **Own money:** budgets, recurring expenses, what is still to come this month, and what is safe to spend each day.
- **Moving over:** import a group from the CSV file that Splitwise exports.
- Works on phones and computers, can be installed, and can be read without a connection.

The full design is in [docs/phase-1-plan.md](docs/phase-1-plan.md).

| I want to | Go to |
|---|---|
| try it on my computer | [Run it on your computer](#run-it-on-your-computer) |
| let friends use it | [Put it online](#put-it-online), steps 1 to 6 |
| give them the Android app | [Android app](#android-app) |
| wake up a paused project, or restore a backup | [When something goes wrong](#when-something-goes-wrong) |

---

# Run it on your computer

You need Node 24, and Docker Desktop (running).

```
nvm use 24.24.0
npm install
npm run db:start
```

The first start downloads about 5 GB. Then copy `.env.example` to `.env.local`, run `npx supabase status`, and paste the publishable key into the file.

```
npm run dev
```

Open http://localhost:5173. Emails are not really sent on your computer: read the codes at http://127.0.0.1:54324. To look inside the database, open http://127.0.0.1:54323.

| Command | What it does |
|---|---|
| `npm test` | Unit tests |
| `npm run test:db` | Database and access-rule tests |
| `npm run test:e2e` | Browser tests. Stop `npm run dev` before, and run `npx playwright install chromium` once |
| `npm run typecheck`, `npm run lint` | Code checks |
| `npx supabase migration up` | Runs new migrations. Keeps your local data |
| `npm run db:reset` | Rebuilds the local database. **Deletes local data** |
| `npm run db:types` | Updates the TypeScript types after a migration |
| `npm run db:stop` | Stops the local database |

- **Google sign-in** needs the hosted project. Accounts with an email and password work locally.
- **Installing and offline use** work only in the finished build, not with `npm run dev`. Run `npm run build`, then `npm run preview -- --port 5173`. Afterwards `npm run dev` may still show the installed version: in the browser's developer tools, open **Application → Service workers** and choose **Unregister**.
- **What uses the internet:** the exchange rate for an expense in another currency, from https://frankfurter.dev, which gets two currency codes and a date. The Android app asks GitHub once a day for a newer version. Photos of bills are read on the device.

---

# Put it online

You need free accounts at **GitHub**, **Supabase** and **Cloudflare**, and a normal **Google** account. Plan about an hour.

Keep a list of these values while you go. The last column says where each one goes in step 5.

| Name | What it is | Kind |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://YOUR_REF.supabase.co` | variable |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Starts with `sb_publishable_` | variable |
| `VITE_SITE_URL` | `https://splitmaar.pages.dev` | variable |
| `VITE_ANDROID_CERT_SHA256` | Fingerprint of your Android key. Only for the Android app | variable |
| `SUPABASE_DB_URL` | Address of the database, with its password | secret |
| `CLOUDFLARE_API_TOKEN` | Lets GitHub deploy the website | secret |
| `CLOUDFLARE_ACCOUNT_ID` | Your Cloudflare account | secret |
| `BACKUP_PASSWORD` | You make it up. Encrypts the backups | secret |
| `ANDROID_KEYSTORE_BASE64` | Your Android key as text. Only for the Android app | secret |
| `ANDROID_KEYSTORE_PASSWORD` | Its password. Only for the Android app | secret |

Variables are public: they end up in the website. **Secrets must never be in a file of this project.** Keep a copy of the secrets in a password manager, because GitHub never shows them again.

## Step 1: Supabase project

1. Create a free project at https://supabase.com/dashboard. Choose the region nearest to you, for example Mumbai. For the database password use **only letters and digits**, at least 20, and save it.
2. Open [**Settings → API Keys**](https://supabase.com/dashboard/project/_/settings/api-keys) and note the publishable key (`sb_publishable_…`). Never use the secret key in this project. The project URL is `https://YOUR_REF.supabase.co`. The ref is also in the address of the dashboard.
3. Press **Connect** at the top, choose **Session pooler**, and note the address. Replace `[YOUR-PASSWORD]` with the database password. This is `SUPABASE_DB_URL`:
   ```
   postgresql://postgres.YOUR_REF:YOUR_PASSWORD@SOMETHING.pooler.supabase.com:5432/postgres
   ```
   The "direct connection" does not work from GitHub.
4. In [**Authentication → Providers**](https://supabase.com/dashboard/project/_/auth/providers), set:
   - Email: **on**, with **Confirm email on**. Sign-ups by email are refused if this is off.
   - Email code length: **8**. Email code expiry: **900** seconds.
   - Minimum password length: **8**.
   - Manual linking: **on**. This lets people link Google from their profile.

The tables are created in step 6. `supabase/config.jsonc` is only for your computer. Do not run `supabase config push`: it would copy local settings to the hosted project.

## Step 2: Email

Supabase's built-in email reaches only your own project team, at 2 messages an hour. Without this step, "Create account" and "Forgot password" do not work for other people, only Google sign-in does.

A normal Gmail account is the simplest free way, because it needs no domain. Use a separate one for the app.

1. In that Google account, turn on **2-Step Verification**, then create an **app password** at https://myaccount.google.com/apppasswords.
2. In Supabase, open the [**SMTP settings**](https://supabase.com/dashboard/project/_/auth/smtp) of Authentication and turn on custom SMTP:
   - Host `smtp.gmail.com`, port `465`
   - Username and sender email: the Gmail address
   - Password: the app password
3. Open the [**email templates**](https://supabase.com/dashboard/project/_/auth/templates). For **Confirm signup**, **Magic link** and **Reset password**, replace the body with the contents of `supabase/templates/code.html`. The app asks for a code, so the default templates with a link do not work.

Gmail limits a personal account to roughly 500 emails a day. The app password belongs only in the Supabase dashboard.

## Step 3: Cloudflare

1. Create a free account at https://dash.cloudflare.com and open **Workers & Pages**. The first time, Cloudflare asks for a name for a `workers.dev` address. Any name will do, because the website does not use it.
2. In the project folder, create the website. Its name becomes its address, here `https://splitmaar.pages.dev`. This is `VITE_SITE_URL`, without a `/` at the end.
   ```
   npx wrangler login
   npx wrangler pages project create splitmaar --production-branch main
   ```
   If somebody else has the name already, Cloudflare adds a few letters to the address. For another name, also change `--project-name` in `.github/workflows/deploy.yml`.
3. Note the **Account ID**, on the same page under **Account Details**. This is `CLOUDFLARE_ACCOUNT_ID`.
4. Open https://dash.cloudflare.com/profile/api-tokens, press **Create Token**, and use the template **Edit Cloudflare Workers**. Its list must contain **Cloudflare Pages: Edit**; add that if it is missing. Choose your account, and **All zones**. The token is shown once. This is `CLOUDFLARE_API_TOKEN`.

## Step 4: Google sign-in, and the addresses that may sign people in

1. In https://console.cloud.google.com, create a project. Open **Google Auth Platform**, fill in the app name and your email, and choose **External**. Leave out the logo, because Google would want to check it first.
2. Under **Clients**, create an OAuth client of type **Web application**. The Android app uses this one too, because it signs in through the browser of the phone.
   - Authorised JavaScript origins: your `VITE_SITE_URL`, and `http://localhost:5173`
   - Authorised redirect URI: `https://YOUR_REF.supabase.co/auth/v1/callback`
3. Under **Branding**, enter your `VITE_SITE_URL` as the application home page, and the same address with `/privacy` at the end as the privacy policy. Under **Authorised domains**, add the address of the website without `https://`. Read the page `/privacy` of the app first: it has to be true for the way you run it.
4. Under **Audience**, press **Publish app**. Until then, only the test users that you list can sign in. The app asks only for name, email and picture, so it needs no review for that. Google may show the address `YOUR_REF.supabase.co` instead of the name "Splitmaar". Sign-in works all the same.
5. In Supabase, open [**Authentication → Providers → Google**](https://supabase.com/dashboard/project/_/auth/providers). Turn it on, and paste the client ID and the client secret. The client secret belongs only there.
6. In Supabase, open [**Authentication → URL Configuration**](https://supabase.com/dashboard/project/_/auth/url-configuration):
   - Site URL: your `VITE_SITE_URL`
   - Redirect URLs, one by one:
     ```
     https://splitmaar.pages.dev/auth/callback
     app.splitmaar.expenses://auth/callback
     http://localhost:5173/auth/callback
     ```
     The second one is the way back into the Android app.

## Step 5: GitHub

1. Create an empty repository at https://github.com/new, without a README. It has to be **public** if friends should download the Android app from it, because a private one shows its files to nobody else. Public also means unlimited free minutes for the automatic checks. Everyone can then read the code, but never the secrets.
2. Open **Settings → Secrets and variables → Actions**. Add the values of your list, each under its exact name: the variables under **Variables**, the secrets under **Secrets**. Leave out the three for Android for now.
3. For `BACKUP_PASSWORD`, make up a long one, at least 20 random characters. In a public repository anyone can download the encrypted backups, so this password is what protects them.

## Step 6: Go online

Everyone can see the email address of a commit in a public repository. Open https://github.com/settings/emails, turn on **Keep my email addresses private**, and copy the address that ends in `@users.noreply.github.com`.

Then, in the project folder:

```
git init --initial-branch main
git config user.email "YOUR_ADDRESS@users.noreply.github.com"
git add .
git status
```

The list must not contain `.env.local`, or a file that ends in `.jks`. Then:

```
git commit -m "First version"
git remote add origin https://YOUR_NAME@github.com/YOUR_NAME/YOUR_REPOSITORY.git
git push -u origin main
```

The name before the `@` makes sure that the right GitHub account is used, if this computer knows more than one.

Open the **Actions** tab on GitHub. **Deploy the website** runs all checks, then creates the tables in Supabase, and puts the website online. It takes about 15 minutes. When it has a green tick, open your `VITE_SITE_URL`.

If it is red, click on it. A missing setting is named there. After you have added it, press **Re-run failed jobs**.

Then test as a stranger would:
- Create an account with an email address that is not yours in Supabase.
- Sign in with Google in a private window.
- Start **Actions → Back up the database → Run workflow** once, and see that it works.

From now on, every change on `main` goes online by itself, **with its migrations**. A pull request only runs the checks.

---

# Android app

## Create your key, once

Android accepts an update only if it is signed with the same key as the version before. Without the key you can never update the app: people would have to remove it and install a new one.

`keytool` comes with Java. If the command is not found, use the one of Android Studio: `& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe"` (older versions: `jre` instead of `jbr`).

In PowerShell, in your user folder and **not** in the project:

```powershell
cd $HOME
keytool -genkeypair -keystore splitmaar.jks -storetype PKCS12 -alias splitmaar -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Splitmaar"
```

It asks for a new password. The alias has to be `splitmaar`. Then read the fingerprint:

```powershell
keytool -list -v -keystore splitmaar.jks -alias splitmaar | Select-String "SHA256:"
```

The part after `SHA256:` (32 pairs like `AA:BB:…`) is `VITE_ANDROID_CERT_SHA256`. Last, copy the key as text:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\splitmaar.jks")) | Set-Clipboard
```

What is now in the clipboard is `ANDROID_KEYSTORE_BASE64`.

1. Add the three Android values to GitHub, as in step 5.
2. **Back up `splitmaar.jks` and its password now**, in two places that are not this computer: for example a USB stick at home, and your password manager. GitHub cannot give them back to you.
3. Run **Actions → Deploy the website → Run workflow** once more. The website then shows the button **Download Android app**, which works as soon as the first version is released. It also confirms that the app is yours, so that invite links open in it.

## Release a version

Wait until the last change on `main` is online, because the app needs the same tables. Then name the version:

```
git tag v1.0.0
git push origin v1.0.0
```

**Release the Android app** in the Actions tab takes about 20 minutes. The signed file is then under **Releases** as `splitmaar.apk`, and the button **Download Android app** on the website leads to it. For the next version use a higher number, for example `v1.0.1`. The app tells its users about it.

To install it, open the downloaded file on the phone. Android asks once whether the browser may install apps. It runs on Android 8 and later.

## Register with Google in 2027

Google is beginning to allow apps from outside the Play Store only if their developer is registered. This starts in January 2027 and [reaches all countries over several months](https://developer.android.com/blog/posts/android-developer-verification-2027). A date for India was not published when this was written (31 December 2026).

Once it applies, an app that is not registered can be installed or updated only after a one-time setup on each phone, [which includes a day of waiting](https://developer.android.com/developer-verification/guides/faq). To spare your friends that, register the app id `app.splitmaar.expenses` with one of these accounts:

| Account | Cost | For |
|---|---|---|
| [Limited distribution](https://support.google.com/android-developer-console/answer/17131204) | Free, no identity document | Up to 50 phones. Each one is approved with a code |
| Full distribution | $25 | Any number of phones |

The website needs none of this.

## Try it on your computer

Needs Android Studio 2026.1.4 or later, with SDK 37, and a phone or an emulator.

```
npm run build
npx cap sync android
npx cap open android
```

Press **Run** in Android Studio. To reach the Supabase on your computer from the phone, run this once after connecting it: `adb reverse tcp:54321 tcp:54321`. For Google sign-in, use the hosted project in `.env.local`.

---

# When something goes wrong

## The app says that the server does not answer

Supabase pauses a free project after a week with little use. The website asks the database for a sign of life three times a day, which makes that unlikely but not impossible. Supabase sends an email about a week before it pauses a project.

1. Open https://supabase.com/dashboard and choose the project.
2. Press **Resume project**. It takes a few minutes. Nothing is lost.

**Do this within a year.** After that, a paused project cannot be resumed.

To see whether the sign of life works, open **Workers & Pages → splitmaar → Settings → Trigger Events → View events** in Cloudflare.

## Backups

Supabase Free has none, so GitHub makes one every Sunday night. It holds all data and accounts, encrypted with your `BACKUP_PASSWORD`. It does **not** hold receipt photos, profile pictures, or the settings of steps 1 to 4.

- GitHub deletes each one after 90 days. Download one from time to time: **Actions → Back up the database → the latest run → Artifacts**.
- GitHub stops the weekly run when nothing changes in a public repository for 60 days, and sends an email about it. Press **Enable workflow** on the same page.

## Restore a backup

This fills a **new** project, so that a mistake cannot destroy what you still have. You need Docker Desktop (running) and **Git Bash**, which comes with Git.

1. Create a new Supabase project, as in step 1, and do steps 2 and 4 for it.
2. In Git Bash, in the project folder, name the **new** database and the password of the backups:
   ```bash
   export SUPABASE_DB_URL='postgresql://postgres.NEW_REF:NEW_PASSWORD@SOMETHING.pooler.supabase.com:5432/postgres'
   export BACKUP_PASSWORD='YOUR_BACKUP_PASSWORD'
   ```
3. Create the tables, then fill them:
   ```bash
   npx supabase db push --yes --remote="$SUPABASE_DB_URL"
   bash scripts/restore.sh ~/Downloads/splitmaar-backup.sql.gz.gpg
   ```
   It ends with `The backup is in the database.` It fills everything or nothing, and refuses a database that has accounts already.
4. Change `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_DB_URL` in GitHub, and run **Deploy the website**. People sign in again with their old passwords.
5. The Android app knows only the old project. Release a new version of it.

## Stay within the free plans

| Service | Limit | What the app does |
|---|---|---|
| Supabase | 500 MB database, 1 GB files, 5 GB traffic a month | Loads lists in pages, and makes photos smaller than 300 KB |
| Cloudflare | Files of the website are free and unlimited. 100,000 runs a day of the small program | It runs three times a day |
| GitHub | Public repository: free. Private: $12 of free use a month, about 2,000 minutes | One deployment uses about 25 minutes, spread over three machines |
