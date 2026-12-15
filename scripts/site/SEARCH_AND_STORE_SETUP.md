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
