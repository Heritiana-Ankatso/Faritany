# Faritany

Apps, an engine and study tools for **Faritany**, the dots-and-territory game that
is played on squared paper.

The rules are in [docs/rules.md](docs/rules.md).

## The project

| Folder | What it is |
| --- | --- |
| `packages/rules` | TypeScript rules core: moves, walls, captures, traps, score. No dependencies. |
| `apps/web` | The app for browsers: play the computer (levels 1 to 7) or two players on one device. |

Planned next: a stronger computer opponent and more lessons.

## Developing

```sh
npm install
npm test          # rules core
npm run dev       # the app at http://localhost:5173
npm run build     # static site in apps/web/dist
```

## Android app

**Install.** On an Android phone, download
[Faritany.apk](https://github.com/Heritiana-Ankatso/Faritany/releases/latest/download/Faritany.apk)
(the newest release) and open it; allow your browser to install apps when Android asks.
**Update.** The app checks for a new release a few times a day and shows a banner; tap
*Download* and install the new APK over the old one. Your games are kept. The web
version links to the APK at the bottom of its home page.

**Installer.** Sur un téléphone Android, téléchargez
[Faritany.apk](https://github.com/Heritiana-Ankatso/Faritany/releases/latest/download/Faritany.apk)
(la dernière version) et ouvrez-le ; autorisez le navigateur à installer des applications
si Android le demande. **Mettre à jour.** L’application cherche une nouvelle version
quelques fois par jour et affiche un bandeau ; touchez *Télécharger* et installez le
nouvel APK par-dessus l’ancien. Vos parties sont conservées.

Releases are made with Actions > *Android release* > Run workflow (version like `0.2.0`).
Every release is signed with the same key, kept in the repository secrets; its
certificate SHA-256 is pinned in `apps/web/android/signing.sha256` and checked before
publishing.

## Android test app

The web app wrapped with Capacitor (`apps/web/android`). GitHub builds a test APK on
every pull request and push to `main`: open the *Android test app* run under Actions and
download `Faritany-test-apk`. It installs beside the released app as *Faritany test*
(id `mg.faritany.app.test`) and is signed with a throwaway debug key, so uninstall the
old test copy before installing a newer one.

Locally (Java 21 and the Android SDK needed):

```sh
npm run build && (cd apps/web && npx cap sync android)
(cd apps/web/android && ./gradlew assembleDebug)
```
