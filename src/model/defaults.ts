import type { Settings, TemplateId, TextStyle } from './types';

export const DEFAULT_TEXT_STYLE: Record<TemplateId, TextStyle> = {
  whiteBar: { font: 'arimo', size: 64, color: '#000000', stroke: null, shadow: false, align: 'center' },
  blackBar: { font: 'poppins', size: 64, color: '#ffffff', stroke: null, shadow: false, align: 'center' },
  none: {
    font: 'anton',
    size: 80,
    color: '#ffffff',
    stroke: { color: '#000000', width: 8 },
    shadow: false,
    align: 'center',
  },
};

export const DEFAULT_SETTINGS: Settings = {
  watermark: { text: '', position: 'bottom-left', opacity: 0.6, enabledByDefault: true },
  lastStyle: null,
};

export const IMAGE_DEFAULT_DURATION = 3;
export const IMAGE_MAX_DURATION = 30;
