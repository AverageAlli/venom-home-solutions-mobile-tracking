# Venom Workbench

Offline job tracker for Venom Home Solutions on the owner's Samsung Galaxy. Requires Android 8.0 or later and an up-to-date Android System WebView. The app uses private on-device storage and has no network permission. Helpers are contacts on the owner's phone.

## Download and install on a Samsung Galaxy

1. On your Galaxy, sign in to GitHub with an account that has access to this repository. Open [venom-workbench.apk](dist/venom-workbench.apk) and tap GitHub’s **Download raw file** button. If you download it on a computer, copy the APK to the phone’s **Downloads** folder.
2. On the phone, open **My Files → Downloads → venom-workbench.apk** and tap **Install**. If prompted, grant **My Files** permission to install unknown apps. If Samsung Auto Blocker stops the install, use the steps in [Samsung’s installation guide](https://www.samsung.com/us/support/troubleshoot/TSG10001914/).
3. Open **Venom Workbench** from the app drawer. Its icon shows the Venom Home Solutions snake-and-tools logo.

To update, download the new APK and install it over the existing app. The supplied APK uses a local development signing key. Updates must use the same key to preserve the existing installation. Keep that key private. If you switch keys, export a backup before uninstalling and restore it after installing the replacement.

## Daily use

1. Create a job with its quote, client information, dates, and status. Schedule multi-day jobs by setting both dates.
2. Add people under **Helpers**. Open a job and use **Assign** to select its crew. Log what you pay helpers under **Log cost → Helper pay**.
3. Record deposits and other payments under **Log payment**. Log materials, tools, and other job costs as separate entries with their actual payment dates.
4. Use **Overview** to browse monthly or yearly cash totals, upcoming work, and unpaid quote balances. Tap a transaction to edit or delete it.
5. Open a job and tap **Generate Quote**. Add descriptions, quantities, and unit prices for labor, materials, or other charges. The app adds the line amounts and updates the job’s quoted total when you tap **Preview Quote**. You can also set the issue date, expiration date, scope, and terms. **Save PDF** on Android creates a printable US Letter document with the logo, Joshua Avenaim’s contact details, the customer and address, and an itemized table that continues across pages. In the dev preview, choose **Print / Save PDF** to use your browser’s print dialog.
6. Tap **Save as template** on a quote preview to save its line items, quantities, and prices. On another job, choose a **Saved template → Use template** to add those lines and adjust them for that job. Rename or remove templates under **Data & backups → Manage quote templates**.
7. Under a job’s **Time & mileage** section, tap **Log time or miles** to record either or both, with a date and optional note. The job shows net cash per logged hour based on money received and expenses recorded. Miles are tracked separately.
8. Open **Data & backups** from the top-right button to export a JSON copy. Restore replaces this phone's records after confirmation. Backups contain client details, quote templates, work logs, and transaction data in readable form. Keep a copy somewhere you can reach after replacing or losing the phone.

**Net cash** is payments received minus recorded job costs. Calendar date and job status don't change which month a transaction counts toward. Amounts are stored in USD cents. **Remaining balance** is the quoted amount minus payments, with a minimum of zero.

The bundled logo came from the company's public profile. The GitHub account available to this workspace exposed the mobile repo, whose initial commit contained only a README. [Venom Home Solutions on Nextdoor](https://nextdoor.com/pages/venom-home-solutions/)

## Build the APK

Use JDK 17 or later, `zip`, and the Android SDK platform and Build Tools below. The build script targets a Linux development environment and produces `dist/venom-workbench.apk`.

```bash
sdkmanager 'platforms;android-35' 'build-tools;35.0.0'
ANDROID_SDK_ROOT=/path/to/android-sdk ./scripts/build-apk.sh
```

By default the script reuses `build/venom-debug.keystore` or generates it on the first build. Preserve it privately if you need to update the pilot in place. To use your own keystore, set `VENOM_KEYSTORE` to its path and enter its password when prompted.

## Future hosting and integrations

Pricing checked December 2, 2026. Running the current app costs **$0/month in hosting**.

| Service | Starting cost | When it fits |
| --- | --- | --- |
| Cloudflare Workers + D1 | **$0/month** within free quotas. Workers Paid starts at **$5/month**. | Lowest-cost option I found for a small API that calls third-party services and stores synced job records. Free includes 100,000 Worker requests/day and 100,000 D1 row writes/day. See the per-database limits before adding substantial data. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| Supabase | **$0/month** for testing, **$25/month** starting price for Pro. | A good fit when shared logins and managed Postgres matter. Free includes a 500 MB database and pauses inactive projects after a week. [Supabase pricing](https://supabase.com/pricing) |
| Firebase | **$0 within eligible quotas**. Cloud Functions require a Blaze billing account. | A good fit if Android push notifications and Firebase services become central to the app. [Firebase plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans) · [Firebase pricing](https://firebase.google.com/pricing) |

Start with Workers and D1 when the first integration is needed. Add owner authentication before syncing records, use the app's stable record IDs to reconcile offline changes, and keep third-party keys in Worker secrets. External API subscriptions are priced separately. [Workers secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

## Feature ideas

- **Receipt photos and CSV export** so material and tool costs are easy to substantiate and hand off at tax time.
- **Job reminders and schedule conflict alerts** so the owner can catch overlapping crew assignments.
- **Quote expiration reminders** so quotes are easier to follow up on.
- **Helper time tracking** so labor costs can be calculated from logged hours and agreed rates.
