import { useState } from 'preact/hooks';
import { makeFixture, type FixtureSpec } from '../../dev/fixtures';
import { detectEncoderRange, type EncoderRange } from '../../media/colorRange';
import { ExportUnsupportedError, exportProject } from '../../media/exporter';
import { importFiles } from '../../media/import';
import { saveVideo } from '../../media/share';
import { DEFAULT_SETTINGS } from '../../model/defaults';
import { appendMedia, createProject, setTransition, updateText } from '../../model/ops';
import type { Transition } from '../../model/types';
import { t } from '../strings';

// The same clips as FIX.red and FIX.green in e2e/helpers/fixtures.ts.
const RED: FixtureSpec = { kind: 'video', width: 1280, height: 720, seconds: 3, color: '#ff0000', toneHz: 440 };
const GREEN: FixtureSpec = { kind: 'video', width: 720, height: 1280, seconds: 2, color: '#00ff00', toneHz: 660 };
// Default transition length from the spec (0.3 s), intensity 1.
const WHITE_FLASH: Transition = { type: 'whiteFlash', duration: 0.3, intensity: 1 };

type Status =
  | { step: 'idle' }
  | { step: 'running'; progress: number }
  | { step: 'done'; seconds: number; video: Blob; range: EncoderRange }
  | { step: 'failed'; message: string; detail: string };

async function fixtureFile(spec: FixtureSpec, name: string): Promise<File> {
  const blob = await makeFixture(spec);
  return new File([blob], name, { type: blob.type });
}

function failed(message: string, e: unknown): Status {
  return { step: 'failed', message, detail: String(e) };
}

/** Milestone 2 page (?mmdebug&device): builds a test meme from generated clips, exports it and times the export. */
export function DeviceCheck() {
  const [status, setStatus] = useState<Status>({ step: 'idle' });

  async function run() {
    setStatus({ step: 'running', progress: 0 });
    try {
      const metas = await importFiles([await fixtureFile(RED, 'red.mp4'), await fixtureFile(GREEN, 'green.mp4')]);
      let p = appendMedia(createProject('whiteBar', DEFAULT_SETTINGS, Date.now()), metas);
      p = updateText(p, p.texts[0].id, { content: 'בדיקה 😭 test' });
      p = setTransition(p, p.clips[0].id, WHITE_FLASH);
      const started = performance.now();
      const video = await exportProject(p, (progress) => setStatus({ step: 'running', progress }));
      const seconds = (performance.now() - started) / 1000;
      // The export measured it already; a successful measurement is cached, so this does not encode again.
      const range = await detectEncoderRange();
      setStatus({ step: 'done', seconds, video, range });
    } catch (e) {
      setStatus(failed(e instanceof ExportUnsupportedError ? t.errNoWebCodecs : t.errExport, e));
    }
  }

  async function save(video: Blob) {
    try {
      await saveVideo(video, 'mememaker-check.mp4');
    } catch (e) {
      setStatus(failed(t.errSave, e));
    }
  }

  return (
    <main class="app device-check">
      <h1>{t.deviceCheck}</h1>
      <button type="button" onClick={run} disabled={status.step === 'running'}>
        {t.runCheck}
      </button>
      {status.step === 'running' && (
        <p>
          {t.exporting} <progress value={status.progress} max={1} />
        </p>
      )}
      {status.step === 'done' && (
        <>
          <p>
            {t.exportTook} {status.seconds.toFixed(1)} {t.secondsUnit}
          </p>
          <p>
            {t.colorRange} {status.range.fullRange ? t.rangeFull : t.rangeLimited}{' '}
            <span dir="ltr">
              ({status.range.sample}, {status.range.via})
            </span>
          </p>
          <button type="button" onClick={() => save(status.video)}>
            {t.saveToGallery}
          </button>
        </>
      )}
      {status.step === 'failed' && (
        <>
          <p role="alert">{status.message}</p>
          <pre dir="ltr">{status.detail}</pre>
        </>
      )}
    </main>
  );
}
