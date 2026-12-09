import { render } from 'preact';
import { App } from './ui/App';
import { installDebugApi } from './dev/debugApi';
import { Compositor } from './render/gl/compositor';
import { layoutFrame, clipDrawRect } from './render/layout';
import { IDENTITY_FX } from './render/effects';
import { importFiles, probeFile } from './media/import';
import { getMediaBlob, getMediaMeta, getThumb } from './media/db';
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
});

render(<App />, document.getElementById('root')!);
