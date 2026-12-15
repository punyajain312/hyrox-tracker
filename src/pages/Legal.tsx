// Privacy policy and terms of use, in plain language. Reachable before an
// account exists (App.tsx shows them during first run too).
import { useState, type ReactNode } from 'react'
import { back } from '../lib/router'
import { setTelemetry, telemetryOn } from '../lib/telemetry'
import { Card, PageHeader, Switch } from '../ui'

const UPDATED = '15 December 2026'
const REPO = 'https://github.com/punyajain312/hyrox-tracker'

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="text-[16px] font-semibold">{title}</h2>
      <div className="mt-2 space-y-2 text-[14.5px] leading-relaxed text-muted [&_b]:font-medium [&_b]:text-text [&_li]:ml-4 [&_li]:list-disc [&_ul]:space-y-1">{children}</div>
    </section>
  )
}

function Contact() {
  return (
    <Block title="Contact">
      <p>
        Questions or requests: open an issue on the project page,{' '}
        <a href={REPO} target="_blank" rel="noreferrer" className="text-workout underline-offset-2 hover:underline">
          github.com/punyajain312/hyrox-tracker
        </a>
        .
      </p>
    </Block>
  )
}

export function Privacy({ bare = false }: { bare?: boolean }) {
  const [on, setOn] = useState(telemetryOn())
  return (
    <div className="mx-auto max-w-2xl pb-10">
      {bare ? <BareBack /> : <PageHeader title="Privacy policy" subtitle={`Updated ${UPDATED}`} backTo="/settings" />}
      {bare && <h1 className="mt-2 text-[28px] font-semibold tracking-tight">Privacy policy</h1>}

      <Card className="mt-2 p-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-medium">Send anonymous crash reports</div>
            <p className="mt-0.5 text-[13px] text-muted">Error messages and a few usage counts, with no account or personal details. Helps fix bugs.</p>
          </div>
          <Switch
            checked={on}
            onChange={(v) => {
              setTelemetry(v)
              setOn(v)
            }}
            label="Send anonymous crash reports"
          />
        </div>
      </Card>

      <Block title="The short version">
        <p>Your data is yours. Stride has no ads, does not sell or share your data, and uses no third-party trackers or analytics.</p>
      </Block>
      <Block title="What is stored, and where">
        <ul>
          <li>
            <b>On your device:</b> everything you log (habits, workouts, runs, water, sleep, journal and settings), in the browser’s storage for this app.
          </li>
          <li>
            <b>On the server, only if you create an account:</b> your email address, your password as an Argon2id hash (never the password itself), one hashed sign-in token per device with its device name, and a copy of your data so it can sync between your devices.
          </li>
          <li>
            The server runs on <b>Render</b> and the database on <b>Neon</b>, both cloud hosting providers. Everything travels over HTTPS.
          </li>
        </ul>
      </Block>
      <Block title="Doubles partner">
        <p>Only if you link with a partner, they can see your email address and a summary your app prepares: your name, streak, how many habits you did today (not which), your training week, running distance, your last run and your last HYROX session. Never your habit names, notes, journal, weights, water or sleep. Either of you can unlink at any time, which stops the sharing.</p>
      </Block>
      <Block title="Crash reports and usage counts">
        <p>If the switch above is on, the app sends an error message when something breaks, plus counts such as “someone finished the setup”. Each report holds only the event, the app version and the kind of device. No account, email, IP address or health data is stored with it, and reports are deleted after 90 days.</p>
      </Block>
      <Block title="Health information">
        <p>What you log can include health information, such as sleep and training. It is used only to show you your own progress, and to share the summary above if you choose a partner.</p>
      </Block>
      <Block title="Your choices">
        <ul>
          <li>Export a full backup at any time in Settings → Backup and data.</li>
          <li>Delete your account in Settings → your account. This removes the account and all its synced data from the server straight away. Data on your device stays until you erase it in Settings → Backup and data.</li>
          <li>Use Stride without an account: then nothing leaves your device except anonymous crash reports, if switched on.</li>
        </ul>
      </Block>
      <Block title="Children">
        <p>Stride is not meant for children under 16.</p>
      </Block>
      <Block title="Changes">
        <p>If this policy changes, the date at the top changes too. Big changes will be shown in the app.</p>
      </Block>
      <Contact />
    </div>
  )
}

export function Terms({ bare = false }: { bare?: boolean }) {
  return (
    <div className="mx-auto max-w-2xl pb-10">
      {bare ? <BareBack /> : <PageHeader title="Terms of use" subtitle={`Updated ${UPDATED}`} backTo="/settings" />}
      {bare && <h1 className="mt-2 text-[28px] font-semibold tracking-tight">Terms of use</h1>}
      <Block title="The service">
        <p>Stride is a free habit and training tracker, provided as it is, without any warranty. Features may change, and the service may be paused or stopped. Keep a backup (Settings → Backup and data) if your data matters to you.</p>
      </Block>
      <Block title="Not medical advice">
        <p>
          Training plans, gym substitutes and progression suggestions are general information, not medical or professional advice. Check with a doctor before starting a new training programme, especially with an injury or health condition. Stop if something hurts. You train at your own risk.
        </p>
      </Block>
      <Block title="Your account">
        <ul>
          <li>One person per account. Keep your password private.</li>
          <li>Do not misuse the service: no automated sign-ups, no attempts to break or overload it, no unlawful content.</li>
          <li>Accounts that misuse the service may be suspended or deleted.</li>
        </ul>
      </Block>
      <Block title="HYROX">
        <p>HYROX is a trademark of its owner. Stride is an independent app and is not affiliated with, endorsed by or sponsored by HYROX. Check the official rulebook for your race.</p>
      </Block>
      <Block title="Liability">
        <p>As far as the law allows, Stride and its maker are not liable for any loss arising from using the app, including lost data or injury during training.</p>
      </Block>
      <Contact />
    </div>
  )
}

function BareBack() {
  return (
    <button type="button" onClick={() => back('/')} className="-ml-2 mt-1 inline-flex h-11 items-center rounded-xl px-2 text-[15px] text-muted hover:text-text">
      ‹ Back
    </button>
  )
}

export default function Legal({ params }: { params: Record<string, string> }) {
  return params.page === 'terms' ? <Terms /> : <Privacy />
}
