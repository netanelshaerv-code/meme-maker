import { render } from 'preact';
import { App } from './ui/App';
import { installDebugApi } from './dev/debugApi';
import { Compositor } from './render/gl/compositor';
import { layoutFrame, clipDrawRect } from './render/layout';
import { IDENTITY_FX } from './render/effects';
import './ui/styles.css';

navigator.storage?.persist?.();
installDebugApi({ Compositor, layoutFrame, clipDrawRect, IDENTITY_FX });

render(<App />, document.getElementById('root')!);
