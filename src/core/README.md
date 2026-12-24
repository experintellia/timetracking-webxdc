# Core of the time tracking fork

The logic of the app without any screens: syncing, tracking rules, time
calculations, import of old backups and the spreadsheet export.

```sh
yarn vitest run src/core
# more simulated chats, with numbers for each case
RUNS=200 yarn vitest run --reporter=verbose src/core/test/network.test.ts
```

| File            | What it does                                                 |
| --------------- | ------------------------------------------------------------ |
| `format.ts`     | The updates that are stored in the chat                      |
| `core.ts`       | Combines updates, notices missing ones and gets them again   |
| `tracker.ts`    | Start, stop, edit, delete, restore, import, issues, accounts |
| `stats.ts`      | Totals per project and period, goals, label suggestions      |
| `fixes.ts`      | Solutions for issues                                         |
| `time.ts`       | Shared time, days, weeks, clock changes                      |
| `old-format.ts` | Backups and updates of the original app                      |
| `ods.ts`        | Spreadsheet export                                           |
| `csv.ts`        | CSV export                                                   |
| `rows.ts`       | The rows of both exports                                     |
| `connect.ts`    | Connects all of it to `window.webxdc`                        |

The files in `test/fixtures` are made up. The code of the old app (0.10.5) wrote them,
so they have its real format and its typical mistakes.

## Limits

- An update that nobody else has stays missing until its device opens the app.
- When the very last update is lost, the others only learn of it after someone
  writes again.
- Between two devices that have not seen each other's edits, the one with the
  later clock wins, even if that clock is wrong.
