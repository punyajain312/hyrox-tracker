# The brief (from the owner, verbatim where it matters)

Build a complete personal habit tracker and HYROX training app: daily habit tracking, HYROX training planning, gym workout tracking, running tracking, weekly and monthly progress analytics, streaks, consistency and personal goals. It should feel like a premium fitness dashboard, habit tracker and personal performance journal.

## Design
Clean, modern and minimal. Inspiration: Linear, Notion, Apple Fitness, Strava, modern productivity dashboards. Dark mode default, black/charcoal background, dark grey cards, white primary text, subtle green accents for completed tasks, blue for workouts, orange for important reminders. Smooth animations and transitions, rounded cards, clean typography, minimal clutter. Responsive (mobile, tablet, desktop). Easy to use with one hand on mobile. Prioritise functionality over decoration. Fast and smooth.

## 2. Main dashboard (Home)
Today's overview: current date and day, greeting, daily completion percentage, habits completed, habits remaining, today's scheduled workout, today's running session if applicable, current streak, weekly consistency percentage.
Daily progress card: daily progress bar, completed/total habits, workout completion, running completion, water intake, sleep tracking.
Quick actions: add a habit, complete a habit, start a workout, log a run, add a journal entry.
Everything updates automatically when something is marked complete.

## 3. Habit tracker
Create custom habits; edit and delete; daily, weekly or specific-day schedules; daily targets; mark complete; completion history; streaks; calendar-based progress; notes on individual habits.
Starter habits (editable and optional): wake up on time, drink sufficient water, morning stretching, follow my workout schedule, complete my daily running session when scheduled, eat healthy, read for 20 minutes, avoid unnecessary screen time, sleep on time, daily journaling.
Do not force all habits every day. Only show habits scheduled for that day.

## 4. HYROX training planner
Weekly schedule: Monday complete rest; Tuesday lower body gym; Wednesday running intervals; Thursday upper body gym; Friday easy run; Saturday HYROX conditioning; Sunday easy long run + easy gym. (Preloaded in src/lib/defaults.ts with every exercise, set, rep, purpose and the 8-week long-run progression 5,6,7,5,7,8,9,6 km.)
Wednesday intervals: record interval distances, interval times, average pace, total distance, notes.
Friday easy run: record distance, time, pace and notes.
Saturday HYROX conditioning: round-based tracker, initial target 3 rounds of 7 stations, rest 2 minutes between rounds. Track each round individually, record completion of each exercise, total workout duration, rest periods, workout notes.
Sunday: run session (progression) + easy gym session, 4 to 6 hours apart.

## 5. Workout tracking
Every workout has its own tracking page: exercise name, target sets, target reps, target distance, actual sets, actual reps, actual weight, completion checkbox, workout duration, notes. Modify weights and reps as I progress. Workout history to see previous performance. Remember the last weight used for each exercise and show it when the next session starts.

## 6. Running tracker
Dedicated dashboard: run date, distance (km), total time, average pace, run type (interval, easy, long), personal bests, weekly distance, monthly distance, progress charts. Manual entry and editing. No GPS or wearable needed.

## 7. Analytics
Overall habit completion %, weekly habit consistency, gym sessions completed, running sessions completed, total km, total gym time, workout completion %, longest habit streak, current streak, monthly performance. Charts and graphs. Weekly report showing what I completed and what I missed.

## 8. Calendar
Green = completed habits, blue = completed workouts, orange = partially completed days, grey = rest days, red = missed scheduled activities. Clicking a date shows that day's habits, workouts, running sessions and notes.

## 9. Streaks and achievements
3/7/30-day consistency streaks, first 5 km, first 10 km, 10 gym sessions, 50 km total, 100 km total, complete an entire training week. Badges and milestone notifications. Do not punish scheduled rest days.

## 10. Journal
How was my day? What did I accomplish? How was my workout? How was my energy? What can I improve tomorrow? Mood selector and optional notes.

## 11. Reminders
Custom reminders for morning habits, gym, running, water, sleep, journaling. Each can be turned on and off.

## 12. Data
Genuinely functional: save habits, completion history, workouts, runs, custom exercises, weights and reps; survive refresh/reopen; edit and delete records; backup/export as CSV or JSON; persistent storage; proper loading, empty and error states; local timezone; no duplicate daily records; weekly schedule follows the calendar.

## 13. Navigation
Bottom navigation on mobile, sidebar on desktop: Home, Habits, Workouts, Running, Analytics, Calendar, Settings.

## 14. Settings
Name or nickname, daily habit targets, weekly workout schedule, workout exercises, running goals, theme, notifications, units (km, metres, kg), data export and backup.
