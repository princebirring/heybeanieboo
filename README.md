# Beanie the Boo Website

Animated website for Beanie the Boo (@beanie.the.boo).

## Publish

The site is on Cloudflare Pages (project `heybeanieboo`), which publishes every push to `main`. No build command; output directory is the repo root.

## Live follower count

`functions/api/stats.js` reads Beanie's Instagram and Facebook follower counts from the public embed widgets, at most once an hour, when someone visits. No key is needed. It needs one setting on the Cloudflare Pages project: `STATS`, a KV namespace binding.

The widgets are not a data API, so Meta can change or block them. The page then shows the last saved numbers, or the ones written in `index.html`.
