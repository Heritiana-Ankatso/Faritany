# Games on two devices

The Android app can host a game for a second phone nearby. Nothing goes through the
internet: the two phones talk over the local network (the same Wi‑Fi, or the host's
hotspot).

## What the players do

1. On the hosting phone: home page > *Host a game*, pick colour, board and rules, then
   *Show the code*. A QR code appears (the icon with squares at the top of the game shows
   it again).
2. On the other phone: join the same Wi‑Fi or the host's hotspot, and scan the code with
   the camera app. It opens `http://IP:8765/?join=KEY` in the browser.
3. On Android the page first asks Chrome to open the game in the Faritany app. If the app
   is installed, the app opens and joins; if not, Chrome comes back to the page, which plays
   in the browser. The page also has an *Open in the Faritany app* button, because Chrome
   may refuse to open an app without a tap.
4. Each phone plays its own colour. *Stop* works as usual: the game ends when both have
   asked since the last move. The hosting phone starts the next game with *Play again*.
   Undo, hints and *Play on from here* are off in these games; *Review* stays.

The game goes into each phone's history. Each phone's own game (the one *Continue the
game* resumes) is left as it was.

## How it works

- **Server** (`apps/web/android/.../lan/`). `LanServer` is a small HTTP and WebSocket
  server in plain Java (no libraries), started by the `Lan` Capacitor plugin. It listens
  on port 8765 (another free port if that one is taken) and serves the same web files
  that the app shows (`BuildFiles`: the build installed by an in-app update, or the APK's
  own files when there is none, looked up at every request, so a guest never gets an older
  build than the host), `/host.json` (app name, package and version) and a WebSocket at `/ws`.
  It only passes messages between the app's JavaScript and the guest. The screen stays on
  while hosting.
- **Who decides.** The hosting app keeps the game (`src/net/protocol.ts`, `HostSession`):
  it checks every move of the guest against the rules and sends the whole game (options,
  moves, requests to stop) after every change. The guest (`GuestClient`) only shows what it
  is sent and asks for moves, so the phones cannot disagree, and a guest that reconnects
  just gets the game again.
- **Messages** are small JSON texts, protocol version 1: the guest says `hello` (version,
  the game's key from the QR code, and its own token), then `move` / `stop` (with the round
  and move number they apply to) and `pong`; the host answers `welcome` / `state`, or
  `reject` (wrong key, game full, other version, bad token), `replaced`, `bye`, and `ping`
  every 10 s. A connection silent for 30 s counts as lost; the guest then tries again.
- **Seat.** The first guest token takes the seat. The same token on a new connection (a
  reload, or the app taking over from the browser, which passes the token in its link)
  replaces the old connection. Another token is refused while the seated guest is connected,
  and gets the seat once that guest is gone.
- **App link.** The page opens
  `intent://IP:PORT/join?key=KEY&token=TOKEN#Intent;scheme=faritany;S.browser_fallback_url=…;end`;
  the app answers the `faritany://` scheme (`AndroidManifest.xml`). No package is named,
  so the released app and the test app both answer (Android asks which if both are
  installed).
- **Guest in the app** connects through the plugin (`LanClient`), because the app's page is
  served over https and the WebView would refuse a plain `ws://` connection from it.

## Limits

- Plain HTTP and WebSocket on the local network, without encryption. The key in the QR
  code keeps out a phone that has not scanned it, nothing more.
- Some networks (guest Wi‑Fi, some offices and schools) stop phones from reaching each
  other; the hotspot works then.
- The hosting phone has to keep Faritany open: Android may stop the server when the app
  is in the background for long.

## Tests

- `apps/web/test/net.test.ts`: host and guest logic, links, QR code.
- `apps/web/android/app/src/test/.../LanServerTest.java` (JUnit, run in the *Android test
  app* workflow): files, paths outside the app, WebSocket framing, pings, closing.
- `BuildFilesTest.java` (JUnit): the guest gets the downloaded build once the host uses it,
  the APK's files otherwise, nothing mixed and nothing outside the build.
