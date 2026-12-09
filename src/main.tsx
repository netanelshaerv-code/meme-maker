import { render } from 'preact';
import { App } from './ui/App';
import { installDebugApi } from './dev/debugApi';
import { Compositor } from './render/gl/compositor';
import { layoutFrame, clipDrawRect } from './render/layout';
import { IDENTITY_FX } from './render/effects';
import { importFiles, probeFile } from './media/import';
import { getMediaBlob, getMediaMeta, getThumb } from './media/db';
import { exportProject } from './media/exporter';
import { planAudio } from './media/audioMix';
import { saveVideo } from './media/share';
import { detectEncoderFullRange, detectEncoderRange, setColrFullRange } from './media/colorRange';
import { addText, appendMedia, createProject, setTransition, updateClip, updateText } from './model/ops';
import { makeFixture } from './dev/fixtures';
import './ui/styles.css';

navigator.storage?.persist?.();
installDebugApi({
  Compositor,
  layoutFrame,
  clipDrawRect,
  IDENTITY_FX,
  makeFixture,
  importFiles,
  probeFile,
  getMediaMeta,
  getMediaBlob,
  getThumb,
  exportProject,
  planAudio,
  saveVideo,
  createProject,
  appendMedia,
  setTransition,
  addText,
  updateText,
  updateClip,
  detectEncoderFullRange,
  detectEncoderRange,
  setColrFullRange,
});
// e2e re-opens exported files with Mediabunny. DEV only: registering the whole namespace in production
// would defeat tree-shaking.
if (import.meta.env.DEV) {
  void import('mediabunny').then((mediabunny) => installDebugApi({ mediabunny }));
}

render(<App />, document.getElementById('root')!);
