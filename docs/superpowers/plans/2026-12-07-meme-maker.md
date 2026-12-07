# MemeMaker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** אפליקציית ווב (PWA) בעברית לאייפון, שמייצרת סרטוני ממים לשורטס: פס טקסט, קליפים, מעברים ואפקטים, וייצוא ל‑MP4 בתוך הטלפון.

**Architecture:**
- מודל הפרויקט הוא אובייקט JSON טהור, וכל פעולת עריכה היא פונקציה טהורה שמקבלת פרויקט ומחזירה פרויקט חדש.
- פונקציה אחת, `resolveScene(project, t)`, מחשבת מה רואים ברגע t: איזה קליפ, באיזה זמן מקור ועם אילו אפקטים.
- Compositor ב‑WebGL2 מצייר את הסצנה. **אותו קוד משמש לתצוגה המקדימה ולייצוא.**
- הייצוא נעשה עם Mediabunny: ‏WebCodecs מפענח את הקליפים, מקודד H.264 ו‑AAC, ובונה קובץ MP4.

**Tech Stack:** TypeScript (strict), Vite, Preact עם ‎@preact/signals, ‏Mediabunny, ‏idb, ‏vite-plugin-pwa, גופנים מ‑@fontsource, ‏Vitest עם happy-dom ו‑fake-indexeddb, ‏Playwright שרץ על Microsoft Edge (‏`channel: 'msedge'`).

**Spec:** `docs/2026-12-06-meme-maker-design.md`

## Global Constraints

- הקנבס של הייצוא בגודל 1080×1920, ‏30 פריימים בשנייה. ‏MP4 עם וידאו H.264 (`avc`) וקול AAC.
- מכשיר היעד: אייפון 12 עד 14 עם iOS 26 ומעלה, ב‑Safari ובמצב PWA ממסך הבית. אין מקודד AAC חלופי. אם `canEncodeAudio('aac')` או `canEncodeVideo('avc')` מחזירים false, מציגים את השגיאה `t.errNoWebCodecs`.
- כל העיבוד קורה בדפדפן. **אסור שתהיה בקשת רשת כלשהי** חוץ מקבצי האפליקציה עצמה. אין אנליטיקס, אין CDN חיצוני, והגופנים נארזים בתוך האפליקציה.
- כל הטקסט בממשק בעברית, ומגיע רק מ‑`src/ui/strings.ts`. ‏`<html lang="he" dir="rtl">`. ציר הזמן תמיד LTR (`dir="ltr"`).
- גופנים: רק 8 הגופנים של `FONTS`, כולם ברישיון OFL וכולם מ‑@fontsource.
- כל מעבר ואפקט נכתב מאפס. לא מעתיקים כלום מ‑CapCut.
- קליפים שהצד הארוך שלהם גדול מ‑1920 מוקטנים בייבוא כך שהצד הארוך יהיה 1920. בכל רגע של ייצוא או תצוגה מפוענח קליפ מקור אחד בלבד.
- אחסון: IndexedDB בשם `mememaker`, גרסה 1. ‏`navigator.storage.persist()` נקרא בפתיחה.
- כתובת האתר: ‏GitHub Pages ברִיפּוֹ הציבורי `meme-maker` בחשבון המשתמש, עם `base: '/meme-maker/'` בבנייה לאוויר.
- **עצירה לאישור המשתמש** לפני כל אחת מהפעולות האלה: התקנת תוכנה במחשב (gh, שדרוג Node), יצירת הריפו הציבורי והדחיפה הראשונה, וכל פעולה שמפרסמת משהו.
- כל commit מסתיים בשורה `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- הבדיקות: `npm test` מריץ את Vitest, ו‑`npm run e2e` מריץ את Playwright על Edge במסך 390×844 עם `hasTouch: true`.
- API לבדיקות (`window.__mm`) זמין רק ב‑DEV או כשיש בכתובת את הפרמטר `mmdebug`.

## Review Focus

1. **קליפים מהמצלמה של האייפון** (קידוד HEVC, צילום HDR, וידאו לאורך עם מטא־דאטה של סיבוב): צריכים להיכנס, להופיע ישרים ובצבעים רגילים.
   - Task 9: בדיקה ש‑`meta.width` ו‑`meta.height` הם הממדים אחרי הסיבוב.
   - Task 16: בדיקה באייפון.
2. **ייצוא שנקטע** (המשתמש עבר לאפליקציה אחרת, או לחץ ביטול): צריכה להופיע שגיאה ברורה, הפרויקט לא נפגע, ואפשר לנסות שוב.
   - Task 10: ‏`AbortSignal` דוחה עם `AbortError` ולא נשמר שום קובץ חלקי.
3. **פרויקט בלי שום קול** (רק תמונות, או קליפים מושתקים): הייצוא עדיין מייצר MP4 תקין.
   - Task 10: בדיקת `export without audio`.
4. **קליפים קצרים מאוד ליד מעברים, ופיצול בקצה של קליפ:** אסור שזה יקרוס או ייצור קליפ ריק.
   - Task 4: פיצול במרחק של פחות מפריים אחד מהקצה לא עושה כלום.
   - Task 6: חצי המעבר מוגבל לחצי מאורך הקליפ.
5. **טקסט ארוך שמערבב עברית, אנגלית ואימוג'י:** נשבר לשורות בתוך הפס, ואם הוא לא נכנס, הגופן קטן.
   - Task 7: בדיקות `wrapText` ו‑`fitTextLayer`.

---

## מבנה הקבצים

```
index.html                      מעטפת HTML, RTL, meta לאייפון
vite.config.ts                  Vite + Preact + PWA, base מ-env BASE
playwright.config.ts            Edge, מובייל, שני webServers (dev, preview)
.github/workflows/deploy.yml    בנייה ופריסה ל-GitHub Pages
public/icons/                   icon-192.png, icon-512.png, apple-touch-icon.png
src/main.tsx                    אתחול: persist(), פונטים, App
src/model/types.ts              כל הטיפוסים + CANVAS
src/model/defaults.ts           סגנונות ברירת מחדל, הגדרות ברירת מחדל
src/model/timeline.ts           חישובי זמן טהורים
src/model/ops.ts                פעולות עריכה טהורות
src/model/ids.ts                newId()
src/render/effects.ts           noise, easing, transitionFx, effectFx, combineFx
src/render/scene.ts             resolveScene
src/render/layout.ts            layoutFrame, clipDrawRect
src/render/fonts.ts             FONTS, fontStack, ensureFontsLoaded
src/render/textLayout.ts        detectDirection, wrapText, fitTextLayer, barTextHeight
src/render/textRaster.ts        renderOverlay (טקסט + סימן מים) לקנבס 2D
src/render/gl/compositor.ts     Compositor (WebGL2)
src/render/gl/shaders.ts        מחרוזות GLSL
src/media/db.ts                 IndexedDB: projects, media, thumbs, settings
src/media/import.ts             probe, downscale, thumbnails
src/media/frames.ts             ClipFrameReader (לייצוא)
src/media/audioMix.ts           planAudio, loadAudioSegment, renderMix
src/media/exporter.ts           exportProject
src/media/share.ts              saveVideo
src/preview/player.ts           Player (תצוגה מקדימה)
src/state/editor.ts             createEditor (signals + שמירה מושהית)
src/ui/strings.ts               כל הטקסטים בעברית
src/ui/styles.css
src/ui/App.tsx                  ניתוב מסכים
src/ui/screens/{Home,NewMeme,Settings,Editor,Export,DeviceCheck}.tsx
src/ui/editor/{Preview,Timeline,Toolbar}.tsx
src/ui/editor/panels/{TextPanel,ClipPanel,TransitionPanel,EffectPanel,AudioPanel}.tsx
src/dev/debugApi.ts             window.__mm + makeFixture
tests/unit/*.test.ts            Vitest
e2e/*.spec.ts                   Playwright
e2e/helpers/fixtures.ts         getFixture(page, spec)
docs/iphone-checklist.md        רשימת בדיקות לאייפון (עברית)
```

---

### Task 1: שלד הפרויקט

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `index.html`, `src/main.tsx`, `src/ui/App.tsx`, `src/ui/strings.ts`, `src/ui/styles.css`, `src/dev/debugApi.ts`, `.gitignore`
- Test: `tests/unit/strings.test.ts`, `e2e/shell.spec.ts`

**Interfaces:**
- Produces: `t` (אובייקט המחרוזות), `App`, ו‑`installDebugApi(extra: Record<string, unknown>): void`. הפונקציה ממזגת את `extra` לתוך `window.__mm`, ופועלת רק ב‑DEV או כשיש `?mmdebug`.

- [ ] **Step 1:** ‏`git init` ואחריו `git branch -M main`.
  - כותבים את קבצי ההגדרות ידנית, בלי סקריפט יצירה אינטראקטיבי.
  - מתקינים את התלויות: `npm i preact @preact/signals mediabunny idb` ובנוסף `npm i -D vite @preact/preset-vite typescript vitest happy-dom fake-indexeddb @playwright/test vite-plugin-pwa`.
  - לא מורידים דפדפנים של Playwright, כי משתמשים ב‑Edge המותקן.
- [ ] **Step 2:** הסקריפטים ב‑package.json:
  - `dev`: `vite --port 5199`
  - `build`: `tsc -b && vite build`
  - `preview`: `vite preview --port 5200`
  - `test`: `vitest run`
  - `e2e`: `playwright test`

  ב‑`playwright.config.ts`:
  - `use: { channel: 'msedge', viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: 'http://localhost:5199' }`
  - שני webServer: dev על 5199, ו‑`npm run build && npm run preview` על 5200.
  - פרויקט בשם `pwa` שמשתמש ב‑baseURL 5200 ומריץ רק את `e2e/pwa.spec.ts`.
- [ ] **Step 3:** כותבים את `src/ui/strings.ts` עם הטקסטים המדויקים האלה:

```ts
export const t = {
  appName: 'ממים', homeTitle: 'הממים שלי', newMeme: 'ממ חדש', settings: 'הגדרות',
  emptyHome: 'עוד אין ממים. לחץ על "ממ חדש" כדי להתחיל',
  templateWhite: 'פס לבן', templateBlack: 'פס שחור', templateNone: 'בלי פס',
  pickClips: 'בחר קליפים מהגלריה', back: 'חזרה',
  tools: { text: 'טקסט', clip: 'קליפ', transition: 'מעבר', effect: 'אפקט', audio: 'שמע' },
  split: 'פצל', speed: 'מהירות', volume: 'עוצמה', mute: 'השתק', earlier: 'הקדם', later: 'דחה',
  remove: 'מחק', duplicate: 'שכפל', confirmDelete: 'למחוק את הממ? אי אפשר לבטל.',
  addText: 'הוסף טקסט', startHere: 'מתחיל כאן', endHere: 'נגמר כאן', inBar: 'בפס', onVideo: 'על הווידאו',
  noTransition: 'בלי מעבר', addMusic: 'הוסף שיר או סאונד',
  watermarkText: 'שם הערוץ', watermarkOn: 'הוסף לכל ממ חדש', opacity: 'שקיפות',
  export: 'ייצוא', exporting: 'מייצא…', cancel: 'ביטול', saveToGallery: 'שמור לגלריה', done: 'סיום',
  effects: { zoomPunch: 'זום חד', shake: 'רעידה', flash: 'הבהוב', slowZoom: 'זום איטי' },
  errNoWebCodecs: 'הטלפון לא תומך בייצוא וידאו. צריך iOS 26 ומעלה.',
  errStorageFull: 'אין מספיק מקום בטלפון. מחק ממים ישנים ונסה שוב.',
  errImport: 'לא הצלחתי לפתוח את הקובץ:', errExport: 'הייצוא נכשל. נסה שוב.',
  exportInterrupted: 'הייצוא נעצר. השאר את האפליקציה פתוחה עד הסוף ונסה שוב.',
  deviceCheck: 'בדיקת מכשיר',
} as const;
```

- [ ] **Step 4:** כותבים בדיקה שנכשלת, `tests/unit/strings.test.ts` → `it('every string is non-empty Hebrew or Latin', …)`. היא עוברת על כל הערכים (גם המקוננים) ומוודאת `value.trim().length > 0`. בנוסף כותבים את `e2e/shell.spec.ts` → `test('home renders RTL with title')`:
  - `expect(page.locator('html')).toHaveAttribute('dir','rtl')`
  - `expect(page.getByRole('heading', { name: 'הממים שלי' })).toBeVisible()`
- [ ] **Step 5:** מריצים `npm test` ו‑`npx playwright test e2e/shell.spec.ts`. מצופה: כישלון, כי App עוד לא מציג כותרת.
- [ ] **Step 6:** כותבים את `index.html` עם:
  - `lang="he" dir="rtl"`
  - `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">`
  - `apple-mobile-web-app-capable=yes`
  - `apple-mobile-web-app-status-bar-style=black-translucent`

  ‏`App` מציג `<h1>{t.homeTitle}</h1>`. ‏`main.tsx` קורא ל‑`navigator.storage?.persist?.()` ול‑`installDebugApi({})`.
- [ ] **Step 7:** מריצים את שתי הבדיקות. מצופה: PASS.
- [ ] **Step 8:** ‏Commit: `chore: scaffold Vite + Preact app shell with Hebrew strings`

---

### Task 2: ‏PWA ופריסה ל‑GitHub Pages (אבן דרך 1 באייפון)

**Files:**
- Modify: `vite.config.ts`, `index.html`
- Create: `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/apple-touch-icon.png`, `.github/workflows/deploy.yml`, `docs/iphone-checklist.md`
- Test: `e2e/pwa.spec.ts`

- [ ] **Step 1:** כותבים בדיקה שנכשלת, `e2e/pwa.spec.ts` (פרויקט `pwa`):
  - `test('manifest is linked and valid')`: ה‑fetch של הקישור `rel=manifest` מחזיר JSON עם `name==='MemeMaker'`, `short_name==='ממים'`, `display==='standalone'`, `dir==='rtl'`, `lang==='he'`, ואייקונים בגודל 192 ו‑512.
  - `test('works offline after first load')`: טוענים את הדף, ממתינים ל‑`navigator.serviceWorker.ready`, מפעילים `context.setOffline(true)` וטוענים מחדש. הכותרת 'הממים שלי' צריכה להיות גלויה.
- [ ] **Step 2:** ‏`npx playwright test --project=pwa`. מצופה: FAIL.
- [ ] **Step 3:** מגדירים `VitePWA({ registerType: 'autoUpdate', manifest: {…כנ"ל, theme_color:'#000000', background_color:'#000000', start_url: '.', scope: '.'}, workbox: { globPatterns: ['**/*.{js,css,html,woff2,png,svg}'], maximumFileSizeToCacheInBytes: 8_000_000 } })` ו‑`base: process.env.BASE ?? '/'`. האייקונים הם PNG בצבע שחור עם האותיות "ממ" בלבן, ומיוצרים פעם אחת בסקריפט עם canvas ב‑Playwright. מוסיפים ל‑`index.html` את `<link rel="apple-touch-icon">`.
- [ ] **Step 4:** ‏`npx playwright test --project=pwa`. מצופה: PASS.
- [ ] **Step 5:** כותבים את `.github/workflows/deploy.yml`:
  - מופעל ב‑push ל‑`main`. רץ על `ubuntu-latest` עם `node 24`.
  - מריץ `npm ci` ואז `BASE=/meme-maker/ npm run build`.
  - מעלה עם `actions/upload-pages-artifact@v3` (‏`path: dist`) ופורס עם `actions/deploy-pages@v4`.
  - ההרשאות: `pages: write` ו‑`id-token: write`.
- [ ] **Step 6:** כותבים את `docs/iphone-checklist.md` בעברית, עם ארבעה חלקים (אבני דרך 1 עד 4). חלק 1: לפתוח את הכתובת ב‑Safari, לבחור "שיתוף ← הוסף למסך הבית", לפתוח מהאייקון, לוודא שהאפליקציה נפתחת על כל המסך, ואז לפתוח שוב במצב טיסה. בשאר החלקים יש בינתיים כותרות בלבד, והם יתמלאו בהמשך.
- [ ] **Step 7:** ‏Commit: `feat: installable offline PWA and Pages deploy workflow`
- [ ] **Step 8: ⛔ עוצרים ומבקשים אישור מהמשתמש.** מסבירים בעברית ומבקשים אישור ל:
  1. `winget install GitHub.cli`
  2. ‏`gh auth login --web`. המשתמש משלים את ההתחברות בדפדפן.
  3. יצירת ריפו **ציבורי** בשם `meme-maker` ודחיפה אליו.

  אחרי האישור:
  - `gh repo create meme-maker --public --source . --push`
  - `gh api -X POST repos/{owner}/meme-maker/pages -f build_type=workflow`
- [ ] **Step 9:** מריצים `gh run watch` ומחכים ל‑success. אחרי זה `curl -sI https://<owner>.github.io/meme-maker/` צריך להחזיר `200`. שולחים למשתמש את הכתובת ואת חלק 1 של רשימת הבדיקות באייפון.

---

### Task 3: מודל וחישובי זמן

**Files:**
- Create: `src/model/types.ts`, `src/model/defaults.ts`, `src/model/ids.ts`, `src/model/timeline.ts`
- Test: `tests/unit/timeline.test.ts`

**Interfaces — Produces:**

```ts
// types.ts
export const CANVAS = { width: 1080, height: 1920, fps: 30 } as const;
export type TemplateId = 'whiteBar' | 'blackBar' | 'none';
export type TransitionType = 'zoomShake'|'trembleZoom'|'blurZoom'|'whiteFlash'|'strobe'|'glitch'|'whipLeft'|'whipRight';
export type EffectType = 'zoomPunch' | 'shake' | 'flash' | 'slowZoom';
export type FontId = 'arimo'|'poppins'|'anton'|'montserrat'|'bebas'|'rubik'|'heebo'|'secular';
export type WatermarkPosition = 'top-left'|'top-right'|'bottom-left'|'bottom-right';
export interface MediaMeta { id: string; kind: 'video'|'image'; name: string; mime: string;
  duration: number; width: number; height: number; hasAudio: boolean; codec: string | null }
export interface ClipTransform { scale: number; x: number; y: number }
export interface ClipEffect { id: string; type: EffectType; start: number; duration: number; intensity: number }
export interface Transition { type: TransitionType; duration: number; intensity: number }
export interface Clip { id: string; mediaId: string; in: number; out: number; speed: number; volume: number;
  muted: boolean; transform: ClipTransform; effects: ClipEffect[]; transitionToNext: Transition | null }
export interface TextStyle { font: FontId; size: number; color: string;
  stroke: { color: string; width: number } | null; shadow: boolean; align: 'center'|'right'|'left' }
export interface TextLayer { id: string; content: string; style: TextStyle; area: 'bar'|'video';
  x: number; y: number; start: number; end: number | null }
export interface AudioItem { id: string; mediaId: string; in: number; out: number; start: number; volume: number }
export interface Watermark { enabled: boolean; text: string; position: WatermarkPosition; opacity: number }
export interface Project { id: string; name: string; createdAt: number; updatedAt: number; template: TemplateId;
  clips: Clip[]; texts: TextLayer[]; audio: AudioItem[]; watermark: Watermark }
export interface Settings { watermark: { text: string; position: WatermarkPosition; opacity: number; enabledByDefault: boolean };
  lastStyle: { template: TemplateId; text: TextStyle } | null }
// timeline.ts
export function clipDuration(c: Clip): number;              // (out - in) / speed
export function clipStarts(p: Project): number[];            // זמן ההתחלה של כל קליפ בפלט
export function totalDuration(p: Project): number;
export function locate(p: Project, t: number): { index: number; local: number; source: number } | null;
// ids.ts
export function newId(): string;                             // crypto.randomUUID()
```

הערכים ב‑`defaults.ts`:
- `DEFAULT_TEXT_STYLE`:
  - `whiteBar`: ‏`{font:'arimo',size:64,color:'#000000',stroke:null,shadow:false,align:'center'}`
  - `blackBar`: ‏`{font:'poppins',size:64,color:'#ffffff',stroke:null,shadow:false,align:'center'}`
  - `none`: ‏`{font:'anton',size:80,color:'#ffffff',stroke:{color:'#000000',width:8},shadow:false,align:'center'}`
- `DEFAULT_SETTINGS`: ‏`{watermark:{text:'',position:'bottom-left',opacity:0.6,enabledByDefault:true},lastStyle:null}`
- `IMAGE_DEFAULT_DURATION = 3`, ‏`IMAGE_MAX_DURATION = 30`

- [ ] **Step 1:** כותבים בדיקות שנכשלות. בכל הבדיקות יש פרויקט עם שני קליפים: A (‏in 1, ‏out 4, ‏speed 2) ו‑B (‏in 0, ‏out 2, ‏speed 1).
  - `clipDuration(A) === 1.5`
  - `clipStarts(p)` שווה ל‑`[0, 1.5]`
  - `totalDuration(p) === 3.5`
  - `locate(p, 1.0)` שווה ל‑`{index:0, local:1.0, source:3.0}`
  - `locate(p, 1.5)` שווה ל‑`{index:1, local:0, source:0}`
  - `locate(p, 3.5)` וגם `locate(p, -0.1)` מחזירים `null`
  - בפרויקט ריק: `totalDuration === 0`
- [ ] **Step 2:** ‏`npx vitest run tests/unit/timeline.test.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים את `types.ts`, ‏`defaults.ts`, ‏`ids.ts` ו‑`timeline.ts`, לפי החתימות שלמעלה.
- [ ] **Step 4:** מריצים שוב. מצופה: PASS.
- [ ] **Step 5:** ‏Commit: `feat(model): project types and timeline math`

---

### Task 4: פעולות עריכה

**Files:**
- Create: `src/model/ops.ts`
- Test: `tests/unit/ops.test.ts`

**Interfaces:**
- Consumes: הטיפוסים, ‏`clipDuration`, ‏`clipStarts`, ‏`locate`, ‏`newId`, ‏`DEFAULT_TEXT_STYLE`, ‏`IMAGE_*` (מ‑Task 3)
- Produces (כולן טהורות, מחזירות `Project` חדש, ומעדכנות את `updatedAt` רק ב‑`createProject` וב‑`duplicateProject`):

```ts
createProject(template: TemplateId, settings: Settings, now: number): Project
appendMedia(p: Project, metas: MediaMeta[]): Project
trimClip(p: Project, clipId: string, edge: 'in'|'out', sourceTime: number, mediaDuration: number): Project
splitAt(p: Project, t: number): Project
moveClip(p: Project, clipId: string, delta: -1 | 1): Project
removeClip(p: Project, clipId: string): Project
updateClip(p: Project, clipId: string, patch: Partial<Pick<Clip,'speed'|'volume'|'muted'|'transform'>>): Project
setTransition(p: Project, clipId: string, tr: Transition | null): Project
addEffect(p: Project, clipId: string, type: EffectType, atLocal: number): Project
updateEffect(p: Project, clipId: string, effectId: string, patch: Partial<Omit<ClipEffect,'id'|'type'>>): Project
removeEffect(p: Project, clipId: string, effectId: string): Project
addText(p: Project, area: 'bar'|'video', style: TextStyle): Project
updateText(p: Project, id: string, patch: Partial<Omit<TextLayer,'id'>>): Project
removeText(p: Project, id: string): Project
addAudio(p: Project, meta: MediaMeta, at: number): Project
updateAudio(p: Project, id: string, patch: Partial<Omit<AudioItem,'id'|'mediaId'>>): Project
removeAudio(p: Project, id: string): Project
duplicateProject(p: Project, now: number): Project
mediaIdsOf(p: Project): Set<string>
```

הכללים שהבדיקות צריכות לקבע:
- **createProject:**
  - `name` בפורמט `'ממ ' + dd/mm HH:MM`.
  - בתבנית עם פס נוצרת שכבת טקסט ריקה (‏`area: 'bar'`, ‏`start: 0`, ‏`end: null`). הסגנון שלה הוא `settings.lastStyle?.text`, אבל רק אם `lastStyle.template === template`. אחרת משתמשים ב‑`DEFAULT_TEXT_STYLE[template]`.
  - בתבנית 'none' השכבה נוצרת עם `area:'video'`, ‏`x:540`, ‏`y:1500`.
  - `watermark.enabled = settings.watermark.enabledByDefault && text !== ''`.
- **appendMedia:** לווידאו `in:0`, ‏`out:duration`. לתמונה `in:0`, ‏`out:3`. ‏`speed:1`, ‏`volume:1`, ‏`transform:{scale:1,x:0,y:0}`.
- **trimClip:** אורך המקור המינימלי הוא 0.1. הגבולות הם `[0, mediaDuration]`. בתמונות, `out` מוגבל ל‑30.
- **splitAt:**
  - לא עושה כלום אם t נמצא במרחק של פחות מ‑`1/30` מקצה של קליפ.
  - `transitionToNext` עובר לחלק השני.
  - כל אפקט שייך לחלק שבו הוא מתחיל, ומשך האפקט נחתך לפי סוף החלק.
- **updateClip:** ‏`speed` מוגבל ל‑0.5–3, ‏`volume` ל‑0–2, ו‑`transform.scale` ל‑0.5–4.
- **setTransition:** על הקליפ האחרון לא עושה כלום. ‏`duration` מוגבל ל‑0.1–1.
- **addEffect:**
  - משך ברירת המחדל: `zoomPunch` 1.0, ‏`shake` 0.5, ‏`flash` 0.4. ‏`slowZoom` נמשך עד סוף הקליפ.
  - האפקט נחתך לפי גבולות הקליפ. ‏`intensity` מתחיל ב‑1 ומוגבל ל‑0–2.
- **addAudio:** ‏`in:0`, ‏`out:meta.duration`, ‏`volume:1`.
- **duplicateProject:** כל המזהים חדשים (פרויקט, קליפים, טקסטים, שמע ואפקטים), ‏`mediaId` נשאר אותו דבר, והשם מקבל את התוספת `' (עותק)'`.

- [ ] **Step 1:** כותבים בדיקה שנכשלת לכל כלל, בבלוק `describe` אחד לכל פונקציה. בדיקות מרכזיות:
  - `splitAt(p, 0.75)` על A מהדוגמה של Task 3 נותן שלושה קליפים: `[{in:1,out:2.5},{in:2.5,out:4},B]`.
  - `splitAt(p, 0.01)` מחזיר `p` ללא שינוי (‏`toEqual`).
  - `updateClip(p, A, {speed: 9}).clips[0].speed === 3`
  - `moveClip(p, B, -1)` מחליף את הסדר.
  - `duplicateProject` לא חולק אף מזהה עם המקור.
- [ ] **Step 2:** ‏`npx vitest run tests/unit/ops.test.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים את `ops.ts`.
- [ ] **Step 4:** מריצים שוב. מצופה: PASS.
- [ ] **Step 5:** ‏Commit: `feat(model): pure editing operations`

---

### Task 5: אחסון (IndexedDB)

**Files:**
- Create: `src/media/db.ts`
- Test: `tests/unit/db.test.ts` (‏`import 'fake-indexeddb/auto'`)

**Interfaces — Produces:**

```ts
export interface ProjectSummary { id: string; name: string; updatedAt: number; thumbMediaId: string | null }
export class StorageFullError extends Error {}
listProjects(): Promise<ProjectSummary[]>          // ממוין לפי updatedAt, מהחדש לישן
getProject(id: string): Promise<Project | undefined>
saveProject(p: Project): Promise<void>
deleteProject(id: string): Promise<void>           // מוחק גם media/thumbs שאף פרויקט אחר לא משתמש בהם
putMedia(meta: MediaMeta, blob: Blob): Promise<void>
getMediaMeta(id: string): Promise<MediaMeta | undefined>
getMediaBlob(id: string): Promise<Blob | undefined>
putThumb(mediaId: string, blob: Blob): Promise<void>
getThumb(mediaId: string): Promise<Blob | undefined>
getSettings(): Promise<Settings>                   // אם אין הגדרות שמורות: DEFAULT_SETTINGS
saveSettings(s: Settings): Promise<void>
```

ה‑stores הם `projects` (מפתח `id`), ‏`media` (ערך `{meta, blob}`), ‏`thumbs` ו‑`settings` (מפתח `'settings'`). שגיאת `QuotaExceededError` מתורגמת ל‑`StorageFullError`.

- [ ] **Step 1:** כותבים בדיקות שנכשלות:
  - שמירה ואחר כך טעינה מחזירות אותו פרויקט.
  - `listProjects` ממוין.
  - `deleteProject` לא מוחק מדיה שפרויקט משוכפל עדיין משתמש בה, ומוחק אותה אחרי שהשני נמחק.
  - `getSettings` במסד ריק מחזיר `DEFAULT_SETTINGS`.
  - `putMedia` שבו ה‑`put` זורק `DOMException('…','QuotaExceededError')` דוחה עם `StorageFullError`.
- [ ] **Step 2:** ‏`npx vitest run tests/unit/db.test.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים עם הספרייה `idb` (‏`openDB('mememaker', 1, { upgrade })`).
- [ ] **Step 4:** מריצים שוב. מצופה: PASS.
- [ ] **Step 5:** ‏Commit: `feat(storage): IndexedDB projects, media, settings`

---

### Task 6: אפקטים, מעברים וסצנה

**Files:**
- Create: `src/render/effects.ts`, `src/render/scene.ts`
- Test: `tests/unit/effects.test.ts`, `tests/unit/scene.test.ts`

**Interfaces — Produces:**

```ts
export interface FrameFx { scale: number; offsetX: number; offsetY: number; rotation: number; blur: number;
  motionBlurX: number; flash: number; rgbSplit: number; glitch: number; seed: number }
export const IDENTITY_FX: FrameFx; // scale 1, כל השאר 0
export function noise(n: number): number;                  // דטרמיניסטי, בטווח [-1, 1]
export function transitionFx(type: TransitionType, phase: 'out'|'in', p: number, intensity: number, frame: number): FrameFx;
export function effectFx(type: EffectType, elapsed: number, duration: number, intensity: number, frame: number): FrameFx;
export function combineFx(a: FrameFx, b: FrameFx): FrameFx; // scale כפל; offsets/rotation/blur/motionBlurX/rgbSplit חיבור; flash/glitch מקסימום; seed = b.seed
// scene.ts
export interface Scene { clipIndex: number; clipId: string; mediaId: string; sourceTime: number;
  transform: ClipTransform; fx: FrameFx; texts: TextLayer[]; watermark: Watermark | null }
export function resolveScene(p: Project, t: number): Scene | null;
```

**העקומות.** ‏I היא העוצמה, ו‑`Ic = min(I, 1)`. ‏`in` מתנהג כמו `out` במהופך: `w_out = ease(p)`, ‏`w_in = 1 - ease(p)`.

| type | ערכים |
|---|---|
| zoomShake | ‏scale `1 + 0.35·I·w` (‏easeInCubic ב‑out, ‏easeOutCubic ב‑in), ‏offsetX/Y `24·I·w·noise(frame)` / `noise(frame+7919)` |
| trembleZoom | ‏scale `1 + 0.2·I·w` (לינארי), ‏offsets `10·I·noise`, ‏rotation `2·I·noise(frame+31)` |
| blurZoom | ‏scale `1 + 0.25·I·w`, ‏blur `24·I·w` |
| whiteFlash | ‏flash `Ic·w` (‏easeInQuad ב‑out, ‏easeOutQuad ב‑in) |
| strobe | ‏flash `((frame >> 1) & 1) === 0 ? 0.9·Ic : 0` |
| glitch | ‏rgbSplit `18·I·w`, ‏glitch `Ic·w`, ‏offsetX `30·I·w·noise(frame)` (לינארי) |
| whipLeft | ‏out: ‏offsetX `-1080·easeInCubic(p)`, ‏motionBlurX `80·I·p`. ‏in: ‏offsetX `1080·(1-easeOutCubic(p))`, ‏motionBlurX `80·I·(1-p)` |
| whipRight | כמו whipLeft, עם סימן הפוך ל‑offsetX |
| effect zoomPunch | ‏scale `1 + 0.3·I·min(1, elapsed/0.08)` |
| effect shake | ‏offsets `20·I·noise(frame)` / `noise(frame+7919)` |
| effect flash | ‏flash `Ic·(1 - elapsed/duration)` |
| effect slowZoom | ‏scale `1 + 0.15·I·(elapsed/duration)` |

כל הערכים מחזירים `seed: frame`.

**resolveScene:**
- `frame = Math.round(t·30)`.
- הקליפ והמקור נקבעים לפי `locate`.
- לכל חיתוך k בזמן `c = starts[k+1]`: ‏`half = min(tr.duration/2, clipDuration(k)/2, clipDuration(k+1)/2)`.
  - כש‑`t ∈ [c-half, c)`: מפעילים את `transitionFx(type,'out',(t-(c-half))/half,…)` על קליפ k.
  - כש‑`t ∈ [c, c+half)`: מפעילים את `'in'`, עם `(t-c)/half`, על קליפ k+1.
- אפקטים פעילים כש‑`local ∈ [start, start+duration)`.
- כל ה‑fx מצורפים יחד עם `combineFx`.
- `texts` = השכבות שבהן `start ≤ t < (end ?? ∞)`.
- `watermark` הוא null כש‑`!enabled || text===''`.

- [ ] **Step 1:** כותבים בדיקות שנכשלות:
  - `noise` דטרמיניסטי ותמיד בטווח [-1,1] (נבדק על 1000 ערכים).
  - `transitionFx('whiteFlash','out',1,1,0).flash === 1` וגם `('in',1).flash === 0`
  - `transitionFx('zoomShake','out',1,1,0).scale ≈ 1.35`
  - `transitionFx('whipLeft','out',1,1,0).offsetX === -1080`
  - `effectFx('zoomPunch',0.04,1,1,0).scale ≈ 1.15`
  - `combineFx` עם zoom ועם flash מכפיל scale ולוקח את ה‑flash המקסימלי.
  - **סצנה:**
    - ב‑t=1.4 (לפני חיתוך ב‑1.5 עם whiteFlash באורך 0.3) מתקבל `clipIndex 0` ו‑`fx.flash > 0.4`.
    - ב‑t=1.5 מתקבל `clipIndex 1` ו‑`fx.flash === 1`.
    - כשקליפ B באורך 0.1 שניות, החצי מוגבל ל‑0.05.
    - טקסט עם `end: 1` לא נמצא ב‑`texts` ב‑t=1.2.
- [ ] **Step 2:** ‏`npx vitest run tests/unit/effects.test.ts tests/unit/scene.test.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים. ‏`noise(n)` עושה hash ל‑n עם mulberry32 וממפה את התוצאה ל‑[-1,1].
- [ ] **Step 4:** מריצים שוב. מצופה: PASS.
- [ ] **Step 5:** ‏Commit: `feat(render): transition/effect curves and scene resolver`

---

### Task 7: פריסה, גופנים וטקסט

**Files:**
- Create: `src/render/layout.ts`, `src/render/fonts.ts`, `src/render/textLayout.ts`, `src/render/textRaster.ts`
- Test: `tests/unit/layout.test.ts`, `tests/unit/textLayout.test.ts`

**Interfaces — Produces:**

```ts
// layout.ts
export interface Rect { x: number; y: number; w: number; h: number }
export interface FrameLayout { bar: Rect | null; barColor: string | null; video: Rect; bgColor: string }
export function layoutFrame(template: TemplateId, barTextHeight: number): FrameLayout;
export function clipDrawRect(mediaW: number, mediaH: number, video: Rect, tr: ClipTransform): Rect;
// fonts.ts
export const FONTS: Record<FontId, { family: string; weight: number; label: string; hebrew: boolean }>;
export function fontStack(id: FontId): string;   // `"${family}", "Rubik", "Apple Color Emoji", sans-serif`
export function ensureFontsLoaded(): Promise<void>;
// textLayout.ts
export type Measure = (text: string, font: string) => number;
export function detectDirection(text: string): 'rtl' | 'ltr';
export function wrapText(text: string, maxWidth: number, font: string, measure: Measure): string[];
export function fitTextLayer(layer: TextLayer, maxWidth: number, maxHeight: number, measure: Measure): { lines: string[]; size: number; height: number };
export function barTextHeight(p: Project, measure: Measure): number;
// textRaster.ts
export function renderOverlay(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  layout: FrameLayout, texts: TextLayer[], watermark: Watermark | null, measure: Measure): void;
```

הערכים:
- **layoutFrame:**
  - ‏'none' → ‏`bar:null`, ‏`video` מכסה את כל הקנבס, ‏`bgColor:'#000000'`.
  - פס → ‏`barH = clamp(barTextHeight + 144, 320, 960)`, ‏`video = {0, barH, 1080, 1920-barH}`.
  - ‏`barColor` ו‑`bgColor` הם `'#ffffff'` (לבן) או `'#000000'` (שחור).
- **clipDrawRect:**
  - הקליפ ממלא את רוחב ה‑video וממורכז אנכית בתוכו.
  - אחר כך מוכפל ב‑`tr.scale` סביב מרכז ה‑video ומוזז ב‑`tr.x` ו‑`tr.y`.
- **FONTS:**
  - arimo: Arimo 700
  - poppins: Poppins 700
  - anton: Anton 400
  - montserrat: Montserrat 800
  - bebas: Bebas Neue 400
  - rubik: Rubik 700
  - heebo: Heebo 900
  - secular: Secular One 400
  - יש עברית ב‑arimo, ‏rubik, ‏heebo ו‑secular.
  - ‏`ensureFontsLoaded` קורא ל‑`document.fonts.load(\`${weight} 64px "${family}"\`, 'אבג abc')` לכל גופן.
  - הייבוא נעשה דרך `@fontsource/<name>/<weight>.css`.
- **wrapText:** שומר על `\n`. שבירה חמדנית לפי רווחים. מילה ארוכה מרוחב השורה נשברת בין אותיות, בלי לפרק גרפמות של אימוג'י (‏`Intl.Segmenter`).
- **fitTextLayer:**
  - גובה שורה: `1.2·size`.
  - אם הגובה גדול מ‑`maxHeight`, מקטינים את הגודל ב‑4 בכל פעם, עד מינימום 28.
  - רוחב מקסימלי: `1080 - 2·60`.
  - בטקסט בפס: `maxHeight = 960-144`.
- **renderOverlay:**
  - **טקסט בפס:** כל השכבות הגלויות מוערמות וממורכזות אנכית בתוך הפס.
  - **טקסט על הווידאו:** הבלוק ממורכז סביב `(x, y)`.
  - `ctx.direction` נקבע לפי `detectDirection`.
  - קודם מצוירים ה‑stroke (‏`lineJoin='round'`) והצל (‏`rgba(0,0,0,0.6)`, ‏blur 8, ‏offsetY 3), ואחר כך המילוי.
  - **סימן מים:** בגופן Poppins 700 בגודל 44 וצבע לבן, עם `globalAlpha=opacity`, ובמרחק 40 פיקסלים מפינת ה‑video.

- [ ] **Step 1:** כותבים בדיקות שנכשלות. ה‑measure המזויף הוא `s => [...s].length * size * 0.5`.
  - `layoutFrame('whiteBar', 100).bar.h === 320` וגם `('whiteBar', 300).bar.h === 444`
  - `detectDirection('שלום world')==='rtl'` וגם `detectDirection('lol שלום')==='ltr'`
  - `wrapText('a b c d', …)` שובר ל‑2 שורות כשיש מקום ל‑3 תווים.
  - `wrapText('😭😭😭…')` לא מפצל אימוג'י.
  - `fitTextLayer` עם 300 מילים מחזיר `size` קטן מ‑64 וגדול או שווה ל‑28, ו‑`height ≤ maxHeight`.
  - `clipDrawRect(1920,1080,{0,320,1080,1600},{scale:1,x:0,y:0})` מחזיר `{x:0, y:320+(1600-607.5)/2, w:1080, h:607.5}`.
- [ ] **Step 2:** ‏`npx vitest run tests/unit/layout.test.ts tests/unit/textLayout.test.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים את ארבעת הקבצים. ‏`npm i @fontsource/arimo @fontsource/poppins @fontsource/anton @fontsource/montserrat @fontsource/bebas-neue @fontsource/rubik @fontsource/heebo @fontsource/secular-one`
- [ ] **Step 4:** מריצים שוב. מצופה: PASS.
- [ ] **Step 5:** ‏Commit: `feat(render): frame layout, fonts, text wrapping and overlay`

---

### Task 8: ‏Compositor ב‑WebGL2

**Files:**
- Create: `src/render/gl/compositor.ts`, `src/render/gl/shaders.ts`
- Modify: `src/main.tsx` (רושם את `Compositor` ב‑`installDebugApi`)
- Test: `e2e/compositor.spec.ts`

**Interfaces — Produces:**

```ts
export interface DrawInput { source: TexImageSource | null; sourceW: number; sourceH: number;
  drawRect: Rect; fx: FrameFx; layout: FrameLayout; overlay: TexImageSource | null }
export class Compositor {
  constructor(canvas: HTMLCanvasElement | OffscreenCanvas, opts?: { scale?: number; preserveDrawingBuffer?: boolean });
  draw(input: DrawInput): void;
  readPixel(x: number, y: number): [number, number, number, number]; // בקואורדינטות 1080×1920
  dispose(): void;
}
```

סדר הציור:
1. ניקוי הקנבס ל‑`bgColor`.
2. scissor לאזור ה‑video.
3. ציור הקליפ ב‑`drawRect`, אחרי טרנספורמציה של fx: ‏scale ו‑rotation סביב מרכז ה‑video, ואז offset.
4. ה‑fragment shader מפעיל את blur (‏13 דגימות ברדיוס `fx.blur`), ‏motionBlurX (‏9 דגימות אופקיות), ‏rgbSplit (‏R ב‑+x, ‏B ב‑‑x), ו‑glitch (‏16 רצועות אופקיות, כל אחת מוזזת ב‑`noise(seed*16+band)·60·glitch` כש‑`|noise(seed+band)| > 0.5`).
5. ‏quad לבן עם alpha של `fx.flash`, עדיין בתוך ה‑scissor.
6. ביטול ה‑scissor, ציור הפס בצבע `barColor`, ואז ה‑overlay (‏RGBA עם premultiplied alpha).

**כל ה‑fx משפיעים רק על אזור הווידאו. הפס והטקסט לא זזים.**

- [ ] **Step 1:** כותבים בדיקות שנכשלות. כל בדיקה רצה עם `page.evaluate` על `window.__mm.Compositor`, עם ההגדרות:
  - המקור הוא canvas אדום בגודל 1280×720.
  - הפריסה היא `layoutFrame('whiteBar', 100)`.
  - ‏`drawRect` שווה ל‑`layout.video`, כך שהקליפ ממלא את כל אזור הווידאו.
  - ‏`preserveDrawingBuffer: true`.
  - `bar is white, video is red`: הפיקסל `(540,100)` לבן, ו‑`(540,960)` אדום.
  - `flash=1 whitens only video`: ‏`(540,960)` לבן, ו‑`(540,100)` עדיין לבן. ההבדל נבדק עם `layoutFrame('blackBar',…)`: ‏`(540,100)` שחור ו‑`(540,960)` לבן.
  - `whip end leaves background`: ‏`offsetX=-1080` → הפיקסל `(540,960)` בצבע ה‑bgColor.
  - `overlay draws on top`: ‏overlay עם פיקסל שחור ב‑`(540,100)` → הפיקסל שחור.
- [ ] **Step 2:** ‏`npx playwright test e2e/compositor.spec.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים.
- [ ] **Step 4:** מריצים שוב. מצופה: PASS.
- [ ] **Step 5:** ‏Commit: `feat(render): WebGL2 compositor with video-area effects`

---

### Task 9: ייבוא מדיה וקבצי בדיקה

**Files:**
- Create: `src/media/import.ts`, `e2e/helpers/fixtures.ts`
- Modify: `src/dev/debugApi.ts` (מוסיפים `makeFixture` ו‑`importFiles`)
- Test: `e2e/import.spec.ts`

**Interfaces — Produces:**

```ts
export interface FixtureSpec { kind: 'video'|'image'; width: number; height: number; seconds?: number;
  color: string; toneHz?: number; rotation?: 0 | 90 }
// debugApi: window.__mm.makeFixture(spec): Promise<Blob>   (Mediabunny: CanvasSource + AudioBufferSource → MP4; image: canvas.toBlob jpeg)
// e2e/helpers/fixtures.ts
export function getFixture(page: Page, name: string, spec: FixtureSpec): Promise<{ name: string; mimeType: string; buffer: Buffer }>;
export const FIX = {
  red: { kind:'video', width:1280, height:720, seconds:3, color:'#ff0000', toneHz:440 },
  green: { kind:'video', width:720, height:1280, seconds:2, color:'#00ff00', toneHz:660 },
  blue4k: { kind:'video', width:3840, height:2160, seconds:1, color:'#0000ff' },
  rotated: { kind:'video', width:1280, height:720, seconds:1, color:'#ff00ff', rotation:90 },
  yellowImg: { kind:'image', width:800, height:800, color:'#ffff00' },
} as const;
// import.ts
export function probeFile(file: File): Promise<Omit<MediaMeta, 'id'>>;
export function downscaleIfNeeded(file: File, meta: Omit<MediaMeta,'id'>): Promise<{ blob: Blob; width: number; height: number }>;
export function makeThumbnail(blob: Blob, kind: 'video'|'image'): Promise<Blob>;  // JPEG ברוחב 160
export function importFiles(files: File[], onProgress?: (done: number, total: number) => void): Promise<MediaMeta[]>; // שומר ב-db: putMedia + putThumb
```

- **probe:** מתבצע עם `new Input({ source: new BlobSource(file), formats: ALL_FORMATS })`.
  - `getDisplayWidth()` ו‑`getDisplayHeight()` מחזירים ממדים אחרי סיבוב.
  - `codec` נלקח מהמסלול. ‏`hasAudio = !!(await input.getPrimaryAudioTrack())`.
  - לתמונה משתמשים ב‑`createImageBitmap(file)`, ו‑`duration` הוא 0.
- **downscale:** כש‑`max(w,h) > 1920`, ‏`k = 1920/max` והממדים מעוגלים למספר זוגי. משתמשים ב‑`Conversion.init({ input, output: new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() }), video: { width, height, fit: 'fill', codec: 'avc' } })`.
- אחרי ש‑`importFiles` מסיים, הקבצים כבר שמורים ב‑db.

- [ ] **Step 1:** כותבים בדיקות שנכשלות:
  - `imports video with audio`: ‏red → ‏`{kind:'video', width:1280, height:720, hasAudio:true}`, ‏`duration ≈ 3 (±0.05)`.
  - `downscales 4K`: ‏blue4k → ‏`width 1920, height 1080`, וה‑blob שנשמר הוא בגודל 1920×1080 לפי probe חוזר.
  - `rotation gives display dims`: ‏rotated → ‏`width 720, height 1280`.
  - `imports image`: ‏`{kind:'image', duration:0, width:800}`.
  - `thumbnail exists`: ‏`getThumb(id)` מחזיר JPEG שגודלו גדול מ‑0.
- [ ] **Step 2:** ‏`npx playwright test e2e/import.spec.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים את `makeFixture` ואת `import.ts`.
- [ ] **Step 4:** מריצים שוב. מצופה: PASS.
- [ ] **Step 5:** ‏Commit: `feat(media): import with probe, 4K downscale, thumbnails; test fixtures`

---

### Task 10: שמע, ייצוא ושמירה, ובדיקת מכשיר (אבן דרך 2 באייפון)

**Files:**
- Create: `src/media/frames.ts`, `src/media/audioMix.ts`, `src/media/exporter.ts`, `src/media/share.ts`, `src/ui/screens/DeviceCheck.tsx`
- Modify: `src/ui/App.tsx` (מסך DeviceCheck נפתח כשיש `?mmdebug&device`)
- Test: `tests/unit/audioMix.test.ts`, `e2e/export.spec.ts`

**Interfaces:**
- Consumes: ‏`resolveScene`, ‏`layoutFrame`, ‏`clipDrawRect`, ‏`barTextHeight`, ‏`renderOverlay`, ‏`Compositor`, ‏`getMediaBlob` ו‑`getMediaMeta`, ‏`locate`, ‏`clipStarts`, ‏`totalDuration`
- Produces:

```ts
// frames.ts
export class ClipFrameReader {
  static open(blob: Blob, meta: MediaMeta): Promise<ClipFrameReader>;
  frames(sourceTimes: number[]): AsyncIterable<{ image: TexImageSource; width: number; height: number }>;
  dispose(): void;
}  // וידאו: CanvasSink(track, { poolSize: 2 }).canvasesAtTimestamps; תמונה: ImageBitmap אחד חוזר
// audioMix.ts
export interface AudioPlanItem { mediaId: string; sourceStart: number; sourceEnd: number; at: number; rate: number; gain: number }
export function planAudio(p: Project, metas: Map<string, MediaMeta>): AudioPlanItem[];
export function loadAudioSegment(blob: Blob, start: number, end: number): Promise<AudioBuffer | null>;
export function renderMix(plan: AudioPlanItem[], total: number, load: (i: AudioPlanItem) => Promise<AudioBuffer | null>): Promise<AudioBuffer | null>;
// exporter.ts
export class ExportUnsupportedError extends Error {}
export function exportProject(p: Project, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<Blob>;
// share.ts
export function saveVideo(blob: Blob, filename: string): Promise<'shared' | 'downloaded' | 'cancelled'>;
```

**planAudio:**
- קליפים: כל קליפ עם `meta.hasAudio && !muted && volume>0` → ‏`{at: start, sourceStart: in, sourceEnd: out, rate: speed, gain: volume}`.
- פריטי שמע: ‏`{at: start, rate: 1, gain: volume}`. הקטע נחתך כך ש‑`at + (sourceEnd-sourceStart) ≤ total`.

**renderMix:** מחזיר null כשהתוכנית ריקה. אחרת יוצר `OfflineAudioContext(2, ceil(total·48000), 48000)`, ולכל פריט `AudioBufferSourceNode` עם `playbackRate=rate`, ‏`GainNode` עם `gain`, ו‑`start(at)`.

**exportProject:**
1. בודק קודם `canEncodeVideo('avc', { width: 1080, height: 1920 })` ו‑`canEncodeAudio('aac')`. אם אחד מהם false, זורק `ExportUnsupportedError`.
2. יוצר `Output(Mp4OutputFormat, BufferTarget)` ו‑`CanvasSource(compositorCanvas, { codec: 'avc', bitrate: new Quality('high') })` עם `frameRate: 30`.
3. אם `renderMix` החזיר buffer, מוסיף `AudioBufferSource({ codec: 'aac', bitrate: new Quality('medium') })`.
4. עובר על הפריימים `f = 0 … ceil(total·30)-1`, מקבץ אותם לפי קליפ, ומושך את הזמנים מ‑`ClipFrameReader.frames`. לכל פריים קורא ל‑`resolveScene`, מצייר (עם cache ל‑overlay לפי המפתח של ה‑texts הגלויים), ומפעיל `videoSource.add(f/30, 1/30)`.
5. ‏`onProgress` מקבל ערך בין 0 ל‑1. ‏`signal.aborted` נבדק בכל פריים. אם הוא true, קוראים ל‑`output.cancel()` וזורקים `DOMException('', 'AbortError')`.
6. בסוף מחזירים `new Blob([target.buffer], { type: 'video/mp4' })`.

**saveVideo:** אם `navigator.canShare?.({ files: [file] })`, קוראים ל‑`navigator.share`. ‏`AbortError` מחזיר `'cancelled'`. אחרת מורידים דרך `<a download>`.

**DeviceCheck:** כפתור "הרץ בדיקה" שמבצע את השלבים:
1. `makeFixture(red)` ו‑`makeFixture(green)`
2. `importFiles`
3. `createProject('whiteBar')` עם הטקסט "בדיקה 😭 test" ומעבר whiteFlash
4. `exportProject`
5. מציג את זמן הייצוא, ואחר כך כפתור "שמור לגלריה".

- [ ] **Step 1:** כותבים בדיקות שנכשלות.
  - **Unit:**
    - `planAudio` מדלג על קליפ מושתק ועל קליפ בלי קול.
    - פריט שמע שחורג מ‑`total` נחתך.
    - `rate` של קליפ במהירות 2 הוא 2.
  - **E2E** (פרויקט: ‏red, אחריו green, עם whiteFlash, טקסט בפס ושם ערוץ). אחרי הייצוא, ה‑blob נקרא מחדש בתוך הדף עם Mediabunny:
    - `export produces valid mp4`: ‏`computeDuration ≈ 5 ± 1/30`, וידאו 1080×1920 עם codec `avc`, ואודיו עם codec `aac`.
    - `first frame layout`: ‏`CanvasSink.getCanvas(0)`: הפיקסל `(540,40)` לבן והפיקסל `(540,1100)` אדומי (‏r>200, ‏g<60). הקליפ red ממלא את הרוחב ונמצא בערך בין y=816 ל‑y=1423.
    - `export without audio`: פרויקט עם `yellowImg` בלבד → ‏MP4 בלי מסלול אודיו, באורך 3 ± 1/30.
    - `abort`: ‏`controller.abort()` אחרי `onProgress>0.2` → דחייה עם `name==='AbortError'`.
- [ ] **Step 2:** ‏`npx vitest run tests/unit/audioMix.test.ts` ו‑`npx playwright test e2e/export.spec.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים את ארבעת המודולים ואת DeviceCheck.
- [ ] **Step 4:** מריצים שוב. מצופה: PASS.
- [ ] **Step 5:** ‏Commit ו‑push: `feat(media): audio mix, MP4 exporter, share, device check page`
- [ ] **Step 6: ⛔ אבן דרך 2 באייפון.** ממלאים בעברית את חלק 2 של `docs/iphone-checklist.md`:
  1. לפתוח את `…/meme-maker/?mmdebug&device`.
  2. ללחוץ "הרץ בדיקה".
  3. לשמור לגלריה.
  4. לבדוק בתמונות: הפס לבן, הטקסט כולל אימוג'י, יש הבהוב במעבר ושומעים צליל.

  שולחים למשתמש ומחכים לתוצאה. **אם הבדיקה נכשלת באייפון, עוצרים ומטפלים בזה עם superpowers:systematic-debugging לפני שבונים את הממשק.**

---

### Task 11: נגן תצוגה מקדימה

**Files:**
- Create: `src/preview/player.ts`
- Test: `e2e/player.spec.ts`

**Interfaces — Produces:**

```ts
export class Player {
  constructor(canvas: HTMLCanvasElement, getProject: () => Project, metas: Map<string, MediaMeta>);
  readonly time: Signal<number>;
  readonly playing: Signal<boolean>;
  seek(t: number): Promise<void>;   // מצייר את הפריים המדויק
  play(): void;                     // חייב להיקרא מתוך מחווה של המשתמש
  pause(): void;
  refresh(): Promise<void>;         // מצייר מחדש אחרי עריכה
  dispose(): void;
}
```

- ה‑Compositor משתמש ב‑`scale: 0.5`.
- לכל קליפ נוצר רכיב `HTMLVideoElement` רק כשצריך אותו, עם `playsInline`, ו‑`src` שהוא objectURL מ‑`getMediaBlob`. ‏`muted` נקבע לפי מצב הקליפ, ו‑`volume = min(1, volume)`. הקליפ הבא מכוון מראש ל‑`in` שלו.
- כשמנגנים: ‏`t = t0 + (performance.now() - wall0)/1000`. כשמגיעים לחיתוך, הקליפ הקודם נעצר והבא מתחיל. השמע נוצר מאלמנטי `HTMLAudioElement` שמסונכרנים בזמן play ו‑seek.
- כש‑`t ≥ total`, הנגן עוצר.
- שכבת ה‑overlay מצוירת מחדש רק כשרשימת הטקסטים הגלויים משתנה.

- [ ] **Step 1:** כותבים בדיקות שנכשלות:
  - `seek draws exact clip`: אחרי `seek(4)` (בתוך green), הפיקסל `readPixel(540,1700)` ירוק.
  - `play advances time`: אחרי `play()` וזמן של 600ms, ‏`time.value` גדול מ‑0.4.
  - `stops at end`: אחרי `seek(4.9)`, ‏`play()` ו‑500ms, ‏`playing.value === false`.
- [ ] **Step 2:** ‏`npx playwright test e2e/player.spec.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים.
- [ ] **Step 4:** מריצים שוב. מצופה: PASS.
- [ ] **Step 5:** ‏Commit: `feat(preview): synced video-element player on the compositor`

---

### Task 12: מסכי בית, ממ חדש והגדרות

**Files:**
- Create: `src/state/editor.ts`, `src/ui/screens/Home.tsx`, `src/ui/screens/NewMeme.tsx`, `src/ui/screens/Settings.tsx`
- Modify: `src/ui/App.tsx`, `src/ui/styles.css`
- Test: `tests/unit/editorState.test.ts`, `e2e/home.spec.ts`

**Interfaces — Produces:**

```ts
// state/editor.ts
export type Selection = { kind: 'clip'|'text'|'audio'|'transition'|'effect'; id: string };
export interface Editor { project: Signal<Project>; selection: Signal<Selection | null>; playhead: Signal<number>;
  apply(fn: (p: Project) => Project): void;  // עדכון immutable + שמירה מושהית של 500ms
  flush(): Promise<void>; }
export function createEditor(p: Project, save: (p: Project) => Promise<void>): Editor;
// App routing
export type Route = { screen: 'home' } | { screen: 'new' } | { screen: 'settings' }
  | { screen: 'editor'; projectId: string } | { screen: 'export'; projectId: string } | { screen: 'device' };
```

**המסכים:**
- **בית:** רשימת פרויקטים (תמונה ממוזערת, שם ותאריך), ‏FAB של `t.newMeme`, ולחיצה ארוכה שפותחת תפריט עם `t.duplicate` ו‑`t.remove`. המחיקה עוברת דרך `confirm(t.confirmDelete)`. כשאין פרויקטים מוצג `t.emptyHome`.
- **ממ חדש:** שלושה כרטיסי תבנית, כל אחד עם תצוגה מוקטנת של הפס. אחרי הבחירה נפתח `<input type=file accept="video/*,image/*" multiple>`, ואז: ‏`importFiles`, ‏`createProject`, ‏`appendMedia`, ‏`saveProject` ומעבר לעורך.
- **הגדרות:** שם ערוץ, מיקום (4 כפתורים), שקיפות (slider בין 0.2 ל‑1) ומתג `t.watermarkOn`. נשמר עם `saveSettings`.
- **שגיאות:** ‏`StorageFullError` מציג את `t.errStorageFull`. שגיאת ייבוא מציגה `t.errImport + ' ' + file.name`.

- [ ] **Step 1:** כותבים בדיקות שנכשלות.
  - **Unit:** שני קריאות `apply` רצופות גורמות לקריאה אחת בלבד ל‑`save` אחרי 500ms (‏`vi.useFakeTimers`). ‏`flush` שומר מיד.
  - **E2E:**
    - `create meme from template`: בית → ממ חדש → פס לבן → ‏`setInputFiles([red, green])` → בעורך יש 2 בלוקים של קליפ.
    - `persists across reload`.
    - `duplicate and delete`.
    - `watermark settings apply to new meme`: מגדירים "marscapun" → ממ חדש → ‏`project.watermark.text === 'marscapun'` (נקרא דרך `__mm`).
- [ ] **Step 2:** ‏`npm test` ו‑`npx playwright test e2e/home.spec.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים.
- [ ] **Step 4:** מריצים שוב. מצופה: PASS.
- [ ] **Step 5:** ‏Commit: `feat(ui): home, new meme and settings screens`

---

### Task 13: העורך – תצוגה, ציר זמן וקליפים (אבן דרך 3 באייפון)

**Files:**
- Create: `src/ui/screens/Editor.tsx`, `src/ui/editor/Preview.tsx`, `src/ui/editor/Timeline.tsx`, `src/ui/editor/Toolbar.tsx`, `src/ui/editor/panels/ClipPanel.tsx`
- Test: `e2e/editor.spec.ts`

**התנהגות** (לפי הסקיצה בסעיף 9 במסמך התכנון):
- **התצוגה המקדימה:** ‏`Preview` עוטף את `Player`.
  - נגיעה על הווידאו בוחרת את הקליפ שנמצא ב‑playhead.
  - **צביטה בשתי אצבעות** משנה את `transform.scale`, ו‑**גרירה באצבע אחת** משנה את `x` ו‑`y`. שניהם עובדים עם pointer events, ומתבצעים דרך `updateClip`.
- **ציר הזמן** (‏`dir="ltr"`):
  - 80 פיקסלים לשנייה. ה‑playhead הוא קו קבוע במרכז, וגלילה אופקית מזיזה את הזמן (`playhead = scrollLeft/80`).
  - כל בלוק מציג את התמונה הממוזערת של הקליפ, ונגיעה בוחרת אותו.
  - בקליפ הנבחר יש ידיות חיתוך בשני הקצוות, עם גרירה שמבצעת `trimClip`.
  - בין קליפים מופיע כפתור ⚡ (נבחר כ‑`transition`), ומתחת לבלוקים שורת שמע.
- **סרגל הכלים:** `t.tools.*`. הכפתור "קליפ" פותח את ClipPanel, שבו:
  - `t.split` (מפעיל `splitAt` במיקום ה‑playhead)
  - `t.speed` (כפתורים 0.5, ‏1, ‏1.5, ‏2, ‏3)
  - `t.volume` (slider בין 0 ל‑2) ו‑`t.mute`
  - `t.earlier` ו‑`t.later`
  - `t.remove`
- **כפתור ייצוא:** מבצע `flush()` ועובר למסך הייצוא.

- [ ] **Step 1:** כותבים בדיקות שנכשלות (פרויקט עם red ו‑green):
  - `split at playhead makes 3 clips`
  - `speed 2 shortens total`: בוחרים את red ולוחצים "2" → ‏`totalDuration(project) === 3.5` (נקרא דרך `__mm`).
  - `reorder and delete`
  - `pinch zooms clip`: מדמים שני מגעים עם `page.touchscreen` דרך CDP, או `dispatchEvent` של PointerEvents → ‏`transform.scale > 1`.
  - `trim handle shortens clip`
- [ ] **Step 2:** ‏`npx playwright test e2e/editor.spec.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים.
- [ ] **Step 4:** מריצים שוב. מצופה: PASS.
- [ ] **Step 5:** ‏Commit ו‑push: `feat(ui): editor with preview, timeline and clip tools`
- [ ] **Step 6: ⛔ אבן דרך 3 באייפון.** ממלאים את חלק 3 ברשימה:
  1. ממ חדש מקליפים אמיתיים מהגלריה, כולל סרטון שצולם במצלמה של האייפון.
  2. צביטה, חיתוך, פיצול ומהירות.
  3. בדיקה שהווידאו עומד ישר ושהצבעים נראים טבעיים.

  שולחים למשתמש ומחכים לתשובה.

---

### Task 14: פאנלים של טקסט, מעבר, אפקט ושמע

**Files:**
- Create: `src/ui/editor/panels/TextPanel.tsx`, `TransitionPanel.tsx`, `EffectPanel.tsx`, `AudioPanel.tsx`
- Modify: `src/ui/editor/Toolbar.tsx`, `src/ui/editor/Preview.tsx` (נגיעה על טקסט בוחרת אותו)
- Test: `e2e/panels.spec.ts`

**התנהגות:**
- **TextPanel:**
  - `<textarea dir="auto">`.
  - רשת של 8 גופנים, שכל אחד מהם מוצג בגופן עצמו עם הדוגמה "ממ Meme 😭".
  - slider לגודל בין 28 ל‑160.
  - צבעים: לבן, שחור, צהוב `#ffe600`, אדום `#ff2d2d` וירוק `#2dff6a`.
  - מתג לקו מתאר (ברוחב 0 עד 16, בשחור או בלבן), מתג לצל, 3 כפתורי יישור, ו‑`t.inBar` מול `t.onVideo`.
  - `t.startHere` ו‑`t.endHere` מגדירים את `start` ו‑`end` לפי ה‑playhead.
  - `t.addText` ו‑`t.remove`.
  - כל שינוי סגנון שומר את `settings.lastStyle = { template, text: style }`, בהשהיה של 500ms.
- **TransitionPanel** (נפתח מ‑⚡):
  - `t.noTransition` ושמונה כפתורים עם השמות: Zoom Shake, ‏Tremble Zoom, ‏Blur & Zoom, ‏White Flash, ‏Strobe, ‏Glitch, ‏Whip ←, ‏Whip →.
  - slider למשך בין 0.1 ל‑1 (ברירת מחדל 0.3), ו‑slider לעוצמה בין 0 ל‑2.
  - כל בחירה מפעילה `Player.seek(cut - half)` ואחריו `play()` לתצוגה מקדימה קצרה.
- **EffectPanel:** ארבעה כפתורים מ‑`t.effects`. כל אחד מוסיף את האפקט במיקום ה‑playhead. יש גם רשימת אפקטים בקליפ, עם עוצמה ומחיקה.
- **AudioPanel:** ‏`t.addMusic` פותח `<input type=file accept="audio/*,video/*">`. הקובץ עובר `importFiles` ואז `addAudio` במיקום ה‑playhead. יש slider לעוצמה, כפתורי `startHere` ו‑`endHere` לחיתוך, ו‑`t.remove`.

- [ ] **Step 1:** כותבים בדיקות שנכשלות:
  - `hebrew emoji text renders in bar`: הקלדת "שלום world 😭" → בפס מופיעים פיקסלים שאינם לבנים (`readPixel` על דגימה של שורה).
  - `font choice persists and becomes default`: בוחרים Rubik → טוענים מחדש → הגופן עדיין rubik. ממ חדש באותה תבנית → מתחיל ב‑rubik.
  - `white flash at cut`: בוחרים White Flash על החיתוך ב‑3.0. אחרי `seek(2.99)` הפיקסל `(540,1100)` כמעט לבן (כל הערוצים מעל 200). אחרי `seek(2.0)` אותו פיקסל אדום.
  - `zoom punch effect`: מוסיפים אפקט ב‑0.5 → ‏`resolveScene(…, 0.7).fx.scale > 1.2`.
  - `music added`: אחרי `setInputFiles(red)` דרך AudioPanel, ‏`project.audio.length === 1`.
- [ ] **Step 2:** ‏`npx playwright test e2e/panels.spec.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים.
- [ ] **Step 4:** מריצים שוב. מצופה: PASS.
- [ ] **Step 5:** ‏Commit: `feat(ui): text, transition, effect and audio panels`

---

### Task 15: מסך ייצוא (אבן דרך 4 באייפון)

**Files:**
- Create: `src/ui/screens/Export.tsx`
- Test: `e2e/export-ui.spec.ts`

**התנהגות:**
- הייצוא מתחיל מיד כשנכנסים למסך. מוצגים פס התקדמות באחוזים, הכיתוב `t.exporting` וכפתור `t.cancel`, שמפעיל `AbortController.abort()`.
- **בסיום:** תצוגה מקדימה ב‑`<video playsInline controls>` של ה‑blob, כפתור `t.saveToGallery`, ש**חייב להיקרא ישירות מהלחיצה** כדי ש‑`share` יעבוד ב‑iOS, וכפתור `t.done` שחוזר לעורך.
- **השגיאות:**
  - `ExportUnsupportedError` מציג `t.errNoWebCodecs`.
  - `AbortError` מציג `t.exportInterrupted`.
  - כל שגיאה אחרת מציגה `t.errExport`, עם כפתור לניסיון חוזר.
- אם `document.visibilityState` עובר ל‑`hidden` בזמן הייצוא, הייצוא מבוטל ו‑`t.exportInterrupted` מוצג.

- [ ] **Step 1:** כותבים בדיקות שנכשלות:
  - `export flow shows save button`: התקדמות עד 100%, הכפתור 'שמור לגלריה' גלוי, וב‑Edge בלי share מתקבלת הורדה (‏`page.waitForEvent('download')`) עם קובץ שגודלו מעל 10KB.
  - `cancel shows interrupted message`
  - `hidden tab interrupts`: ‏`page.evaluate` מגדיר `Object.defineProperty(document,'visibilityState',{value:'hidden'})` ומפעיל `visibilitychange`.
- [ ] **Step 2:** ‏`npx playwright test e2e/export-ui.spec.ts`. מצופה: FAIL.
- [ ] **Step 3:** מממשים.
- [ ] **Step 4:** מריצים את כל החבילה: `npm test && npm run e2e`. מצופה: הכול PASS.
- [ ] **Step 5:** ‏Commit ו‑push: `feat(ui): export screen with save-to-gallery`
- [ ] **Step 6: ⛔ אבן דרך 4 באייפון.** חלק 4 ברשימה: לבנות ממ מלא בסגנון monium ועוד אחד בסגנון marscapun, לייצא, לשמור לגלריה, ולהעלות ניסיון לשורטס כסרטון פרטי. שולחים למשתמש ומחכים לתשובה.

---

### Task 16: בדיקת פרטיות עם REA, השוואת מראה וסגירה

**Files:**
- Create: `docs/privacy-check.md`, `e2e/privacy-flow.ts` (סקריפט שמתחבר ב‑CDP)
- Modify: `docs/iphone-checklist.md`

- [ ] **Step 1:** בודקים את `node -v`. ‏REA דורש Node 24.x בגרסה 24.22.1 ומעלה, או 26.12.1 ומעלה. כרגע מותקן 24.19.0.
  - **⛔ עוצרים ומבקשים אישור** ל‑`winget upgrade OpenJS.NodeJS.LTS`.
  - אחרי השדרוג מוודאים שהגרסה עומדת בדרישה.
  - **לא מריצים `rea-agents setup`.** משתמשים רק ב‑CLI דרך `npx`, כדי לא לשנות את ההגדרות של Claude.
- [ ] **Step 2 (בדיקה סטטית):** ‏`npm run build`, ואז מריצים את `npx -y rea-agents@latest analyze-web-bundle --help` כדי לברר את הדגלים. מריצים את הבדיקה על `dist/assets/*.js` עם `--json > rea-bundle.json`.
  **עובר אם:** רשימת ה‑endpoint candidates לא כוללת שום כתובת `http(s)://` חיצונית. מותרות רק כתובות יחסיות, ‏`blob:` ו‑`data:`.
- [ ] **Step 3 (בדיקה בזמן ריצה):**
  1. מפעילים את `msedge.exe --remote-debugging-port=9333 --user-data-dir=<scratchpad>/edge-rea "https://<owner>.github.io/meme-maker/?mmdebug"`.
  2. מריצים את `rea list-browser-targets` ואת `rea inspect-web-page` (הדגלים לפי `--help`), עם חלון תצפית ארוך ככל ש‑REA מאפשר.
  3. בתוך החלון מריצים את `e2e/privacy-flow.ts`. הסקריפט משתמש ב‑`chromium.connectOverCDP('http://127.0.0.1:9333')`, מייבא fixtures, עורך ומייצא.

  **עובר אם:** כל בקשות הרשת שנרשמו הן ל‑`https://<owner>.github.io` או ל‑`blob:` ו‑`data:`.
  אם ל‑REA אין חלון שמכסה את כל התהליך, הסקריפט רושם בעצמו את `page.on('request')` לאורך אותו תהליך ובודק את אותו כלל.
- [ ] **Step 4:** כותבים בעברית את `docs/privacy-check.md`: הפקודות שהורצו, הסיכום של שתי הבדיקות, והמסקנה.
- [ ] **Step 5 (השוואת מראה):**
  1. מייצאים שני ממים לדוגמה, אחד בפס לבן ואחד בפס שחור, ושומרים מהם פריים ב‑PNG.
  2. מצלמים מחדש בדפדפן המובנה פריים מסרטון שורטס אחד של ‎@monium ואחד של ‎@marscapun.
  3. מציגים למשתמש את הזוגות זה לצד זה, ומכוונים את גודל הגופן ואת הריווח (‏`DEFAULT_TEXT_STYLE`, ושוליים של 144 ב‑`layoutFrame`) לפי מה שהוא אומר.
- [ ] **Step 6:** ‏Commit ו‑push: `docs: REA privacy check and final iPhone checklist`
