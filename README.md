# Stride: habits and HYROX training

A personal habit tracker and HYROX training log that runs in the browser and installs to a phone's home screen. Everything is stored on the device, works offline, and can be backed up as JSON or exported as CSV.

## What it does

- **Home:** today's completion, streak, weekly consistency, today's workout and run, water and sleep, the day's habits, quick actions.
- **Habits:** daily, specific-day or times-per-week habits, count targets (for example 20 minutes of reading), notes, streaks, history calendar. Only the habits scheduled for a day are shown. Some habits complete themselves: water (when the water log reaches the target), workout, run and journal.
- **Workouts:** the HYROX week (Monday rest, lower body, intervals, upper body, easy run, HYROX conditioning, long run plus easy gym) with a tracking page per session: sets, reps and weights, the last weight used for each exercise, a session timer, and a round tracker with a rest countdown for HYROX conditioning. The plan and exercises are editable.
- **Running:** manual runs (no GPS needed) with pace, interval splits, the 8-week long-run progression, weekly and monthly distance, personal bests and charts.
- **Analytics, Calendar, Journal, Achievements, Reminders, Settings.**

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # logic tests
npm run build      # production build in dist/
```

## Data

- Stored in IndexedDB on this device (falls back to localStorage). Nothing is sent anywhere.
- One record per habit per day and per session per day, so a day can never be counted twice.
- Dates use the local calendar, weeks run Monday to Sunday.
- **Back up regularly** from Settings → Data: clearing the browser's site data erases it.

## Install on a phone

Serve the `dist/` folder over HTTPS (for example GitHub Pages), open it on the phone, then "Add to Home Screen". It then opens full screen and works offline. Reminders appear while the app is open; with no server, it cannot alert when fully closed.
