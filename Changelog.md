# Changelog

## Unreleased

- New sync core: all devices end up with the same entries, whatever order updates arrive in, and lost updates are sent again. The stored format is new, so move old data over with a backup.
- Entries belong to the person who made them. In groups you see one person at a time, and starting a task only stops your own timer.
- Advanced option to link several accounts of one person
- The Entries tab shows how many entries need a look: never stopped, overlapping, longer than 12 hours, in the future, or ending before they start
- Time shared by overlapping entries counts only once
- Problems can be fixed with one tap, for example by splitting an entry around another one, and a long entry can be confirmed as correct
- fix: unreadable dialogs in dark mode
- Deleted entries can be restored
- Projects and sub-projects: write them into the label, as in `website: relaunch: build`. The app suggests what fits while you type.
- Calendar of a day or week on the statistics page, with the names of the tasks
- Projects and tasks can be renamed in all entries at once, or merged into another one
- New statistics page: week, month, quarter, year, all time or any range, for everything or for one project
- Own pie chart, year map and time of day chart instead of the chart libraries, also per project. The app file is 50 kB smaller, and the charts work in dark mode.
- Monthly goals, in total and per project
- New first screen with a big timer. Below it are your recent tasks with the time spent on them today, one tap starts them.
- "Forgot to stop?" suggests end times and shows how much time gets saved
- Option to name tasks afterwards, as in gtimelog. It belongs to a person and is off at first.
- Export as a spreadsheet (.ods) whose totals follow when you edit it
- Export as CSV
- Export of one project or one period from the statistics page
- Send the statistics of any period or project as a picture
- Over and undertime for a quarter, a year or all time, when there is a monthly goal
- Backups keep goals, settings and confirmed lengths. The original app can still read them.
- The import tells you how many entries were added
- Backups of single months can be imported one after the other, entries over the end of a month are joined
- A break or task that you add while a timer runs interrupts the timer, instead of making it look forgotten
- Faster with many entries: the screens are worked out once per change instead of several times
- Works on phones with an older browser engine (Chrome 89 or newer)
- New look: the top of Track has the colour of the running project, and every project has the same colour everywhere
- New app icon, still the stopwatch with a task and its start button
- Statistics are folded up at first, and what you open stays open next time. The bars show the projects in their colours.
- Swipe left or right in the statistics for the next or last week, month or year
- Tap an entry to edit, delete or restore it. Going back, the list is where you left it.
- Adding an entry suggests the time since the last one
- A website version for one browser, which also opens without internet
- fix: on iPhones, "Forgot to stop?" opened the date picker by itself, and the keyboard covered or moved parts of the app
- fix: an entry could be saved without a name
- fix: entries from the bot import with a slash in their name could not be opened
- fix: exporting a single month gave running or month-crossing entries a wrong start or end
- fix: wrong or missing weeks around New Year in the statistics
- fix: times entered on the day the clocks change were an hour off

## 0.10.5

- increase CI node version to 24 to fix build
- Fix TS issues
- Move from ava test runner to vitest.
- Disable autocomplete for the label on Android, because there it was interfering with keyboard input
- add WofWca to contributors

## 0.10.1

- fix git tag

## 0.10.0

- add empty-screen for task distribution pie-chart component
- fix: quick tasks duration are not updated when day changes
- add option to set webxdc document title
- add view to see time per label for all time
- add button to take over start date to end date to the create entry screen.
- enable label autocompletion feature by default and remove the setting for it.

## 0.9.0

- feat: a way to pause active task from tasks list.
  This allows to pause / unpause task by using just spacebar
- fix: going to "Statistics" crashing the app sometimes

## 0.8.0

- small style fixes for stats view on small screens
- add autocomplete support in create and edit entry page
- fix month and week stats at year border (from other years than the current one) #50

## 0.7.0

- fix scrolling stuttering bug on iOS
- add confirmation dialog when deleting entry from entry page
- tidy up entries page (put view options in menu in header)
- add option to create entries manually

## 0.6.0

- fix typo in "why is my month missing" dialog
- fix weird sidewards overscrolling bug in statistics/weekPage
- add "Time spend by task" to Statistics
- move to react-router for routing
- add yesterday to quickstats
- new entries tab design
- improved edit entry design
- show edit entry errors to user

## 0.5.0

- add Stats for time on days in week/month
- Introducing the Statistics tab
- make "simons bot format" an devmode option (hidden by default)
- move licenses to own credits page
- move devmode to credits page
- move import/export to new backup page
- improve backup page
- move about and options to dedicated pages
- improve about page
- show version on more page

## 0.4.0

- fix: edit entry form visually bugs back to previous state
- changed: use webxdc types npm package
- optimize icon

## 0.3.0

- fix: process out of order updates again

## 0.2.0

- manifest: simplify description and remove version property
- add an icon
- add option to hide Stats Summary on Track Page
- fix: ignore adding entries that already exist
- fix: stats on track page on small devices
- fix: disable bounce scrolling where not appropriate (iOS)
- fix: remove useless scrollbars on desktop on non-mac

## 0.1.0

- Initial Public release
