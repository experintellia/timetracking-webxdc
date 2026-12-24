# <img src="public/icon.png" width=22 /> TimeTracking.xdc

| Track                                                                | Entries                                                 | Statistics                                                            | Calendar                                                  |
| -------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------- |
| ![the running timer and recent tasks](./README-ASSETS/TrackPage.png) | ![the list of entries](./README-ASSETS/EntriesPage.png) | ![time per day and project in a month](./README-ASSETS/StatsPage.png) | ![a week as a calendar](./README-ASSETS/CalendarPage.png) |

Time tracking on several devices without a cloud, as a [webxdc](https://webxdc.org) app for Delta Chat and other messengers. It is a fork of [Simon-Laux/timetracking-webxdc](https://github.com/Simon-Laux/timetracking-webxdc).

Send it to yourself in the saved messages and track your time on all your devices. In a group, everyone has their own log, and you can switch between people. If you use different accounts on your devices, link them under More > Options > Advanced, so that they count as one person.

- **Track** with one tap. Starting a task stops the last one. Or name your tasks when they are done, as in gtimelog (More > Options).
- **Projects** are part of the name, as in `website: relaunch: build`, with as many levels as you like.
- **Works offline.** Devices end up with the same entries, whatever order updates arrive in, and get lost updates again.
- **Finds mistakes**, like timers that were never stopped or entries that overlap, and offers a fix. Shared time counts once.
- **Statistics** for any period and every project, with monthly goals and a calendar.
- **Export** as a spreadsheet whose totals follow when you edit it (.ods, for LibreOffice, OpenOffice and Excel), as CSV, or the statistics as a picture.

### Moving to a new version or another chat

Every version is a new message with empty storage. Export a backup in the old one (More > Backup) and import it in the new one. This also works with backups of the original app.

## Developing

The syncing and the rules of time tracking are in [src/core](./src/core/README.md), separate from the screens.

We use `yarn` as package manager, node version `24` and `prettier` for formatting. We recommend using a node version manager like [nvm](https://github.com/nvm-sh/nvm) or [fnm](https://github.com/Schniz/fnm).

Starting a live server to develop

```sh
yarn dev
```

Running unit test:

```sh
yarn unit-tests
```

Running all tests:

```sh
yarn test
```

Building the app and using it in Chrome, with several simulated devices (set `CHROME` to the path of the program if it is not found):

```sh
yarn e2e
```

Fix formatting:

```sh
yarn fix-formatting
```

Package as webxdc:

```sh
yarn build
```

### As a website

The app also runs as a normal website, for one browser and without syncing. [web/webxdc.ts](./web/webxdc.ts) does what the messenger does otherwise: it keeps the entries in the browser and downloads exports as files.

```sh
yarn dev:web
yarn build:web
```

The second one makes the folder `dist-web`, which any web server can serve, also in a subfolder. The server needs https, or the page does not open without internet and a second tab does not notice the first one.

### Making a new release

Bump the version with this command (it also creates a git tag)

```sh
yarn version --patch # or --minor or --major
git push && git push --tags
```

if you want you can also package it:

```sh
yarn build
```

you will find the `.xdc`-file inside of `dist-zip/`.
