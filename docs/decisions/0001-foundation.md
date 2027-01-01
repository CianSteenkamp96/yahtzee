# 0001: One web codebase, an Android shell and Cloudflare

TypeScript, Vite and Preact. Capacitor wraps the same web files for Android, and later for iPhone. From step 2, one Cloudflare
Worker serves the web app and runs each room as a Durable Object.

- One codebase for everything. The owner already runs another game this way.
- With web files, the Android app can update itself without an app store.
- Cloudflare's free plan is enough for a group of friends.
- **We started over instead of improving the first version,** because the owner wanted another approach and look. It stays in the
  history, under the tag `v0-react`.
