import { render } from 'preact';
import { App } from './ui/App';
import { installDebugApi } from './dev/debugApi';
import './ui/styles.css';

navigator.storage?.persist?.();
installDebugApi({});

render(<App />, document.getElementById('root')!);
