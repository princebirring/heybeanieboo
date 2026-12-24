# Beanie the Boo Website

Animated website for Beanie the Boo (@beanie.the.boo).

## Publish

The site is on Cloudflare Pages (project `heybeanieboo`), which publishes every push to `main`. No build command; output directory is the repo root.

## Live follower count

`functions/api/stats.js` reads Beanie's follower and post counts from Instagram about once a day and renews its own access token. The page falls back to the numbers written in `index.html` if it can't load them.

It needs two settings on the Cloudflare Pages project:

- `STATS`: a KV namespace binding
- `IG_TOKEN`: a secret with a long-lived Instagram token (Business or Creator account, `instagram_business_basic` permission). Never commit it.

If nobody visits for 60 days the token expires. Generate a new one and replace `IG_TOKEN`.

Reel likes and views are not live; edit them in `index.html`.
