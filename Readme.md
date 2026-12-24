# <img src="public/icon.png" width=22 /> TimeTracking.xdc

| Track                                                            | Entries                                                              | Stats                                                                 | More                                                           |
| ---------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------- |
| ![screenshot of the track screen](./README-ASSETS/TrackPage.png) | ![screenshot of the entries screen](./README-ASSETS/EntriesPage.png) | ![screenshot of the statistics screen](./README-ASSETS/StatsPage.png) | ![screenshot of the more screen](./README-ASSETS/MorePage.png) |

This is a simple timetracking webxdc app, and a fork of [Simon-Laux/timetracking-webxdc](https://github.com/Simon-Laux/timetracking-webxdc).

You can send it to youself in the saved messages and timetrack across multiple devices. In a group, everyone has their own log, and you can switch between people. If you use different accounts on your devices, link them under More > Options, so that they count as one person.

It's timetracking on multiple devices, but without the need for a cloud.

## Developing

The syncing and the rules of time tracking are in [src/core](./src/core/README.md), separate from the screens.

We use `yarn` as packagemanger, node version `18` and `prettier` for formatting. We recommend using a node version manager like [nvm](https://github.com/nvm-sh/nvm) or [fnm](https://github.com/Schniz/fnm).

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

you will find the `.xdc`-file it inside of `dist-zip/`.
