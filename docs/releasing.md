# Putting a version online

## The web app

The first time needs the owner's yes: see the issue "Put the web app online for the first time".

**Before the key goes in,** set this up on GitHub. No file here can do it, and nothing warns when it is missing:

- The environment `web` exists, and only the branch `main` may use it. Look at this also when it is there already: GitHub makes one without any rule when the workflow runs before it exists.
- `main` takes changes only through a pull request with five passed checks, also from administrators: "Lint, types, unit tests and build", "Browser tests", "Android app", "Android updates" and "Secrets and dependencies". A new check does not count until it is added there.
- `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are secrets of that environment, never of the repository. Every workflow on every branch here could read those.

**Each time:**

1. Raise `version` in `package.json` in a pull request, if people should see another number in "About". A new version reaches them without that too.
2. Run `npm run publish:web`. It needs the [GitHub CLI](https://cli.github.com) and the right to write here.
3. Follow it with `gh run watch`, or under "Actions" on GitHub. It runs all checks of the web app again, publishes, and compares what is online with what was tested.

Everyone gets the new version by itself, at a quiet moment. See [0013](decisions/0013-offline-and-online.md).

**To compare it again yourself:** check out the commit that is online, and run `npm ci`, `npm run build` and `node scripts/online.ts https://yahtzee.burnpile.workers.dev`. This only reads.

## When something is wrong

| What | Do |
|---|---|
| The run is red before "Put it online" | Nothing changed online. Fix it on `main` and run it again |
| The run is red at "Put it online" | It may be online or not. It does not go back by itself then. Compare it yourself with the commit of this run and with the one before, as above. If it is half of each or you do not want it, do the line "A mistake is online" |
| The run is red at "Compare what is online with it" | It went back to the version before by itself. Look at the step after it. If that failed too, do the next line |
| A mistake is online | Undo the change in a pull request, and publish `main` again. That takes some minutes. Saved games stay, also those of the newer version |
| The step says "Cloudflare gives code 10000" or "9109" | The key is wrong, was removed or has expired. The owner makes a new one |
| The service worker itself is wrong, and keeps phones on a bad version | Publish a `sw.js` that removes itself: in `install` call `skipWaiting()`, and in `activate` delete the stores that start with `app-`, then call `registration.unregister()`. Browsers always fetch `sw.js` again, whatever is stored. Never delete anything else. `tests/e2e/offline.spec.ts` fails with such a worker, and then nothing can be published: take that file out in the same pull request, and bring it back with the repaired worker |
| The key may have leaked | The owner deletes it in Cloudflare at once. Then compare what is online, as above |
