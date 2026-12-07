export const CANVAS = { width: 1080, height: 1920, fps: 30 } as const;

export type TemplateId = 'whiteBar' | 'blackBar' | 'none';

export type TransitionType =
  | 'zoomShake'
  | 'trembleZoom'
  | 'blurZoom'
  | 'whiteFlash'
  | 'strobe'
  | 'glitch'
  | 'whipLeft'
  | 'whipRight';

export type EffectType = 'zoomPunch' | 'shake' | 'flash' | 'slowZoom';

export type FontId = 'arimo' | 'poppins' | 'anton' | 'montserrat' | 'bebas' | 'rubik' | 'heebo' | 'secular';

export type WatermarkPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface MediaMeta {
  id: string;
  kind: 'video' | 'image';
  name: string;
  mime: string;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  codec: string | null;
}

export interface ClipTransform {
  scale: number;
  x: number;
  y: number;
}

export interface ClipEffect {
  id: string;
  type: EffectType;
  start: number;
  duration: number;
  intensity: number;
}

export interface Transition {
  type: TransitionType;
  duration: number;
  intensity: number;
}

export interface Clip {
  id: string;
  mediaId: string;
  in: number;
  out: number;
  speed: number;
  volume: number;
  muted: boolean;
  transform: ClipTransform;
  effects: ClipEffect[];
  transitionToNext: Transition | null;
}

export interface TextStyle {
  font: FontId;
  size: number;
  color: string;
  stroke: { color: string; width: number } | null;
  shadow: boolean;
  align: 'center' | 'right' | 'left';
}

export interface TextLayer {
  id: string;
  content: string;
  style: TextStyle;
  area: 'bar' | 'video';
  x: number;
  y: number;
  start: number;
  end: number | null;
}

export interface AudioItem {
  id: string;
  mediaId: string;
  in: number;
  out: number;
  start: number;
  volume: number;
}

export interface Watermark {
  enabled: boolean;
  text: string;
  position: WatermarkPosition;
  opacity: number;
}

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  template: TemplateId;
  clips: Clip[];
  texts: TextLayer[];
  audio: AudioItem[];
  watermark: Watermark;
}

export interface Settings {
  watermark: {
    text: string;
    position: WatermarkPosition;
    opacity: number;
    enabledByDefault: boolean;
  };
  lastStyle: { template: TemplateId; text: TextStyle } | null;
}
