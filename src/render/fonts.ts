import '@fontsource/arimo/700.css';
import '@fontsource/poppins/700.css';
import '@fontsource/anton/400.css';
import '@fontsource/montserrat/800.css';
import '@fontsource/bebas-neue/400.css';
import '@fontsource/rubik/700.css';
import '@fontsource/heebo/900.css';
import '@fontsource/secular-one/400.css';
import type { FontId } from '../model/types';

export const FONTS: Record<FontId, { family: string; weight: number; label: string; hebrew: boolean }> = {
  arimo: { family: 'Arimo', weight: 700, label: 'Arimo', hebrew: true },
  poppins: { family: 'Poppins', weight: 700, label: 'Poppins', hebrew: false },
  anton: { family: 'Anton', weight: 400, label: 'Anton', hebrew: false },
  montserrat: { family: 'Montserrat', weight: 800, label: 'Montserrat', hebrew: false },
  bebas: { family: 'Bebas Neue', weight: 400, label: 'Bebas Neue', hebrew: false },
  rubik: { family: 'Rubik', weight: 700, label: 'Rubik', hebrew: true },
  heebo: { family: 'Heebo', weight: 900, label: 'Heebo', hebrew: true },
  secular: { family: 'Secular One', weight: 400, label: 'Secular One', hebrew: true },
};

export function fontStack(id: FontId): string {
  return `"${FONTS[id].family}", "Rubik", "Apple Color Emoji", sans-serif`;
}

export async function ensureFontsLoaded(): Promise<void> {
  await Promise.all(
    Object.values(FONTS).map((f) => document.fonts.load(`${f.weight} 64px "${f.family}"`, 'אבג abc')),
  );
}
