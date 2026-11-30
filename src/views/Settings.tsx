import { useRef, useState } from 'react'
import { MONTHS } from '../lib/dates'
import { Button, Card, Header, NumberField, Sheet, useToast } from '../components/ui'
import { Toggle } from '../components/ExerciseBlock'
import { askNotify, beep, flash, notifySupported, unlockAudio } from '../lib/alerts'
import { download, exportCSV, importCSV, type ImportResult } from '../lib/csv'
import { useExercises } from '../lib/exercises'
import { finished, plural } from '../lib/training'
import { signOut } from '../lib/auth'
import { downloadBackup, importFile } from '../lib/backup'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import { syncNow, useSync } from '../lib/sync'
import type { Session } from '@supabase/supabase-js'

export default function Settings({ session }: { session: Session | null }) {
  const settings = useStore((s) => s.settings)
  const set = useStore((s) => s.setSettings)
  const setUnit = useStore((s) => s.setUnit)
  const pending = useStore((s) => Object.keys(s.dirty).length)
  const sync = useSync()
  const file = useRef<HTMLInputElement>(null)
  const [toast, show] = useToast()
  const [busy, setBusy] = useState(false)
  const csvFile = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<ImportResult | null>(null)
  const { all, get } = useExercises()

  const status =
    sync.status === 'local' ? 'Saved on this device only'
    : sync.status === 'syncing' ? 'Syncing…'
    : sync.status === 'offline' ? `Offline. ${plural(pending, 'change')} will sync when you're back online.`
    : sync.status === 'error' ? `Couldn't sync: ${sync.error}`
    : pending ? `${plural(pending, 'change')} waiting to sync`
    : sync.at ? `Synced ${new Date(sync.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : 'Up to date'

  return (
    <div className="mx-auto max-w-[560px] pb-28">
      <Header title="Settings" back="/" />
      <div className="flex flex-col gap-6 px-4 pt-2">
        <Section title="Account">
          <Card className="p-4">
            {session ? (
              <>
                <div className="text-[15px]">{session.user.email}</div>
                <div className={`mt-1 text-[13px] ${sync.status === 'error' ? 'text-[#ff6b6b]' : 'text-mute'}`}>{status}</div>
                <div className="mt-4 flex gap-2">
                  <Button className="flex-1" disabled={sync.status === 'syncing'} onClick={() => syncNow().then(() => show(useSync.getState().status === 'error' ? 'Sync failed' : 'Synced'))}>Sync now</Button>
                  <Button kind="ghost" className="flex-1" onClick={() => signOut()}>Sign out</Button>
                </div>
              </>
            ) : (
              <div className="text-[14px] text-mute">{supabase ? 'Not signed in.' : 'Accounts are switched off in this build, so your data stays on this device. Export a backup now and then.'}</div>
            )}
          </Card>
        </Section>

        <Section title="Units">
          <div className="grid grid-cols-2 gap-2">
            {(['kg', 'lb'] as const).map((u) => (
              <button key={u} aria-pressed={settings.unit === u} onClick={() => { if (settings.unit === u) return; setUnit(u); show(`Weights now in ${u}. Your history was converted too.`) }} className={`h-12 rounded-xl text-[15px] font-medium ${settings.unit === u ? 'bg-ink text-bg' : 'bg-raised text-mute'}`}>
                {u === 'kg' ? 'Kilograms (kg)' : 'Pounds (lb)'}
              </button>
            ))}
          </div>
        </Section>

        <Section title="Default rest between sets">
          <div className="flex items-center gap-3">
            <div className="w-44"><NumberField label="Default rest seconds" value={settings.defaultRest} step={15} onChange={(v) => set({ defaultRest: Math.round(v) })} /></div>
            <span className="text-[14px] text-mute">seconds</span>
          </div>
        </Section>

        <Section title="When rest is over">
          <Card className="px-4">
            <Toggle label="Play a sound" on={settings.restSound !== false} onChange={(on) => { set({ restSound: on }); if (on) { unlockAudio(); beep() } }} />
            <Toggle label="Flash the screen" hint="Easier to notice in a loud gym." on={settings.restFlash !== false} onChange={(on) => { set({ restFlash: on }); if (on) flash() }} />
            {notifySupported() && (
              <Toggle
                label="Notify me when the app is in the background"
                hint="Your phone may only show this when gWEB is added to the home screen."
                on={!!settings.restNotify}
                onChange={async (on) => {
                  if (on && !(await askNotify())) return show('Notifications are blocked for this site')
                  set({ restNotify: on })
                }}
              />
            )}
            <p className="py-3 text-[13px] text-mute">The phone also buzzes, where it can.</p>
          </Card>
        </Section>

        <Section title="Move from another app">
          <Button className="w-full" disabled={busy} onClick={() => csvFile.current?.click()}>Import from Strong or Hevy</Button>
          <p className="mt-2 text-[13px] text-mute">
            Export your workouts as a CSV file from the other app (Strong: Settings → Export data. Hevy: Settings → Export &amp; import data → Export workouts), then pick that file here.
          </p>
          <input
            ref={csvFile}
            type="file"
            accept=".csv,text/csv,text/plain"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try {
                setPreview(importCSV(await f.text(), all, settings.unit))
              } catch (err) {
                show(err instanceof Error ? err.message : 'Import failed')
              }
            }}
          />
        </Section>

        <Section title="Backup">
          <div className="flex gap-2">
            <Button className="flex-1" onClick={downloadBackup}>Export</Button>
            <Button className="flex-1" disabled={busy} onClick={() => file.current?.click()}>Import</Button>
          </div>
          <p className="mt-2 text-[13px] text-mute">Export saves everything to one file. Import adds a file's routines and workouts to what you have.</p>
          <Button
            className="mt-3 w-full"
            onClick={() => download(exportCSV(finished(useStore.getState().workouts), (id) => get(id).name, settings.unit), `gweb-workouts-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv')}
          >
            Export workouts as a spreadsheet
          </Button>
          <p className="mt-2 text-[13px] text-mute">A CSV file with one row per set. Opens in Excel, Numbers or Google Sheets.</p>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              setBusy(true)
              try {
                await importFile(f)
                show('Backup imported')
              } catch (err) {
                show(err instanceof Error ? err.message : 'Import failed')
              } finally {
                setBusy(false)
              }
            }}
          />
        </Section>
        <p className="text-center text-[12px] text-faint">gWEB · version 0.1</p>
      </div>
      <Sheet open={!!preview} onClose={() => setPreview(null)} title={preview ? `Import from ${preview.source === 'strong' ? 'Strong' : 'Hevy'}` : ''}>
        {preview && (
          <div className="flex flex-col gap-3">
            <p className="text-[15px]">
              Found <span className="num font-semibold">{plural(preview.workouts.length, 'workout')}</span>
              {preview.workouts.length > 0 && (() => {
                const m = (t: number) => `${MONTHS[new Date(t).getMonth()]} ${new Date(t).getFullYear()}`
                const a = m(Math.min(...preview.workouts.map((w) => w.startedAt)))
                const z = m(Math.max(...preview.workouts.map((w) => w.startedAt)))
                return <span className="text-mute">{a === z ? ` from ${a}` : ` from ${a} to ${z}`}</span>
              })()}
              .
            </p>
            {preview.newExercises.length > 0 && (
              <div className="rounded-xl bg-raised/60 p-3 text-[14px]">
                <div className="text-mute">
                  {preview.newExercises.length} {preview.newExercises.length === 1 ? "exercise isn't" : "exercises aren't"} in the library, so {preview.newExercises.length === 1 ? 'it' : 'they'}'ll be added as your own:
                </div>
                <div className="mt-1 max-h-28 overflow-y-auto">{preview.newExercises.map((e) => e.name).join(', ')}</div>
              </div>
            )}
            <p className="text-[13px] text-mute">Weights are read as {settings.unit}{preview.source === 'hevy' ? ' (converted if needed)' : ''}. Importing the same file again won't make duplicates.</p>
            <div className="mt-2 flex gap-2">
              <Button className="flex-1" onClick={() => setPreview(null)}>Cancel</Button>
              <Button
                kind="primary"
                className="flex-[2]"
                disabled={!preview.workouts.length}
                onClick={() => {
                  const st = useStore.getState()
                  for (const e of preview.newExercises) if (!st.exercises[e.id]) st.saveExercise(e)
                  for (const w of preview.workouts) st.saveWorkout(w)
                  show(`Imported ${plural(preview.workouts.length, 'workout')}`)
                  setPreview(null)
                }}
              >
                Import
              </Button>
            </div>
          </div>
        )}
      </Sheet>
      {toast}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-[13px] font-medium uppercase tracking-[0.08em] text-mute">{title}</h2>
      {children}
    </section>
  )
}
