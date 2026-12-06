# Faritany

Apps, an engine and study tools for **Faritany**, the dots-and-territory game that
is played on squared paper.

The rules are in [docs/rules.md](docs/rules.md).

## The project

| Folder | What it is |
| --- | --- |
| `packages/rules` | TypeScript rules core: moves, walls, captures, traps, score. No dependencies. |
| `apps/web` | The app for browsers: play the computer (levels 1 to 7) or two players on one device. |

Planned next: a stronger computer opponent, lessons, and the Android app.

## Developing

```sh
npm install
npm test          # rules core
npm run dev       # the app at http://localhost:5173
npm run build     # static site in apps/web/dist
```

## Android test app

The web app wrapped with Capacitor (`apps/web/android`). GitHub builds a test APK on
every pull request and push to `main`: open the *Android test app* run under Actions and
download `Faritany-test-apk`. It is signed with a throwaway debug key, so uninstall the
old copy before installing a newer one.

Locally (Java 21 and the Android SDK needed):

```sh
npm run build && (cd apps/web && npx cap sync android)
(cd apps/web/android && ./gradlew assembleDebug)
```
