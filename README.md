# Faritany

Apps, an engine and study tools for **Faritany**, the dots-and-territory game that
is played on squared paper.

The rules are in [docs/rules.md](docs/rules.md).

## The project

| Folder | What it is |
| --- | --- |
| `packages/rules` | TypeScript rules core: moves, walls, captures, traps, score. No dependencies. |
| `apps/web` | The app for browsers: two players on one device. |

Planned next: a computer opponent with strength levels, and the Android app.

## Developing

```sh
npm install
npm test          # rules core
npm run dev       # the app at http://localhost:5173
npm run build     # static site in apps/web/dist
```
