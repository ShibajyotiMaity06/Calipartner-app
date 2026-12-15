# CaliPartner search and store setup

Use `www.calipartner.site` for public pages. The signed-in experience at `app.calipartner.site` and private routes such as `/progress` stay out of search results.

## Google Search Console

1. Sign in to [Search Console](https://search.google.com/search-console) with the account that will own the domain property. Select **Add property**, choose **Domain** and enter `calipartner.site` without a protocol or path.
2. Copy the entire TXT value Google provides. In Cloudflare, open **calipartner.site → DNS → Records → Add record**. Choose **TXT**, enter `@` for the name and paste the value into **Content**. Keep the default TTL. Save it alongside any existing records.
3. Return to Search Console and choose **Verify**. If verification fails, wait for DNS propagation and retry. Leave the record in place after verification. See [Google's verification steps](https://support.google.com/webmasters/answer/9008080?hl=en).
4. Open **Indexing → Sitemaps**. Submit [the public sitemap](https://www.calipartner.site/sitemap.xml) and check for **Success**. Only the canonical site needs submission. The release includes nine indexable pages. See [Sitemaps report](https://support.google.com/webmasters/answer/7451001).
5. Use **URL inspection** for [Home](https://www.calipartner.site/), [Features](https://www.calipartner.site/features) and [Download](https://www.calipartner.site/download). Choose **Test live URL**, check that crawling and indexing are allowed, then **Request indexing**. Compare the Google-selected canonical with the public URL after it is indexed.
6. Monitor **Page indexing** for exclusions and **Performance → Search results → Queries** for CaliPartner impressions, clicks and search terms. Do not request indexing for account, invitation or personal data URLs. [Recrawling can take days to weeks and does not guarantee inclusion](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl).

## Store listings

Use [the English listing](./store-listing.json) only for a release containing the described features. The draft is for English (India). Review contact details, plan terms and the privacy policy before publication.

- In [Google Play Console](https://play.google.com/console/), select the app with package `app.calipartner.mobile`. Open the main store listing under Store presence. Set the name and short description from `google` and use the shared description as the full description. Add the icon, feature graphic, screenshots from the release build and support details. Complete the applicable app access, Data safety, health, age rating, account deletion, testing and release steps. See [Google Play setup](https://support.google.com/googleplay/android-developer/answer/9859152).
- In [App Store Connect](https://appstoreconnect.apple.com/), select the matching bundle ID and set the name, subtitle, keywords, promotional text and description. Add the support and privacy URLs, actual screenshots, privacy responses, age rating and reviewer access. Use release notes for updates. See [Apple's product page guidance](https://developer.apple.com/app-store/product-page/).
- Lead with screenshots showing the food diary, workout calendar, selected friend sharing and a dated photo journey using consenting demo data. Keep private information and unreleased Feed screens out of screenshots.
- After each listing becomes publicly accessible, set the corresponding Cloudflare build variable. Use `EXPO_PUBLIC_GOOGLE_PLAY_AVAILABLE=true` for Google Play and the numeric store ID for `EXPO_PUBLIC_APPLE_APP_ID`. Rebuild the public site and verify each link on [Download](https://www.calipartner.site/download). Leave unavailable stores unconfigured.
- Review search traffic, store visitors and installs by locale. Use real conversion data before changing screenshots or keywords.

## Release dependencies

Deploy both new SQL migrations in order and the paused `feed-api` function before publishing this app build. Apply migrations through the normal Supabase release process. No existing Feed records are deleted. Use a fresh iOS and Android development build to include the local ProgressReel module. An over-the-air JavaScript update alone cannot install it. Verify camera and gallery saves, reopening the vault, sharing to a real app and video playback on both platforms. Check the dates at 20 and 21 photos and verify that notes and weights are absent from the exported file.

Friend progress is separate from squad sharing and the public bio. Both friends start with all progress categories off. A user can open Settings → Friends and sharing, select an accepted friend, choose fields and save. The friend can review the most recent 30 local calendar days. Removing or blocking the friend ends access. A new friendship starts private again.

## Website release checks

- Confirm the production Cloudflare build uses the Supabase project intended for the release. Keep service credentials out of the browser bundle. Confirm the root and www hosts land on public pages and the app host preserves OAuth callbacks.
- Check [Privacy](https://www.calipartner.site/privacy), [Terms](https://www.calipartner.site/terms), [Support](https://www.calipartner.site/support) and [Account deletion](https://www.calipartner.site/delete-account) while signed out. Test receiving and replying to a support request at the published address. Confirm the privacy contact, retention practices, analytics and vendor disclosures with the operator.
- Confirm the provider dashboard is live for each enabled country. In a sandbox, test checkout, cancellation, delayed confirmation, restore and entitlement revocation. Do not promise a trial on paid checkout. The separate squad offer has its own eligibility rules.

## Store review handoff

CaliPartner uses bundle ID and Android application ID `app.calipartner.mobile`. Read the marketing version from app/app.config.ts and the production build number from the signed EAS artifact. Production auto-increments remote build numbers. Check the privacy manifest, entitlements, screenshots, content ratings and intended countries against those exact artifacts.

1. Set the public Privacy URL in both consoles and supply the account deletion URL in Google Play. Review [Apple's guidelines](https://developer.apple.com/app-store/review/guidelines/), [Google's user data policy](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en) and [Google's deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en). The [GitHub pre-submission checklist](https://github.com/mjmirza/app-store-compliance/blob/main/docs/PRE-SUBMISSION-CHECKLIST.md) is a secondary checklist.
2. Configure Apple OAuth in Supabase and the Apple developer account, verify redirects and sign-in on a signed iOS build, then enable EXPO_PUBLIC_APPLE_SIGN_IN_ENABLED=true for that build. Review Apple guideline 4.8 before offering Google sign-in on iOS. Verify Firebase configuration files, push credentials, maps, health permissions and native billing products in EAS.
3. In App Store Connect review information and Play Console app access, select email and password sign-in. Provide the Free account for subscription screens and the Pro account for testing gated screens. Include instructions to open Progress, Workouts and Photos. The accounts are synthetic and separate from customer data. Never publish credentials in release notes, screenshots or listings.
4. Use the local release workstation to copy one password at a time. The files are encrypted for that Windows user. Replace free with pro for the second login.

```powershell
$review = Import-Clixml -LiteralPath "$env:LOCALAPPDATA\CaliPartner\review-free.xml"
$review.UserName
$review.GetNetworkCredential().Password | Set-Clipboard
```

5. Clear the clipboard after pasting. Recheck both logins on clean installs before submission. The complimentary Pro access ends on 15 December 2027 UTC. Revalidate access before expiry. Verify purchase-only flows through store sandbox purchases. Use separate disposable fixtures to test deletion. See [Apple review access](https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review/) and [Google review access](https://support.google.com/googleplay/android-developer/answer/15748846?hl=en).
