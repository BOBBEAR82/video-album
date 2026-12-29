# 苏姨的视频相册

A personal iPhone web app that turns photos and video clips into a video album with music. It is a gift for one user in the family.

## The user

- Not technical. Uses an iPhone with larger text, but not the largest size.
- Some websites may be blocked or slow for her.
- Mostly uses new photos, plus some old printed and scanned ones.
- Shares finished videos in WeChat chats and Moments, and watches them on her phone.
- Personal details and dates are in `CLAUDE.local.md`, which is never committed.
- The app must be installed, tested and solid on her phone before the handover date. Assume updates after that are difficult.

## Non-negotiables

1. **Works fully offline** after first setup. No server, database, login, AI service, analytics, CDN or web fonts at runtime. Bundle everything.
2. **Private.** Photos and videos never leave her phone.
3. **All interface text in Simplified Chinese.** Plain, warm, short wording, including errors.
4. **Simple first.** When a feature and simplicity conflict, choose simplicity.
5. **Free** to host and run.

## Main flow

1. **Home:** one large 新建相册 button, with recent albums below as thumbnails. Tap one to continue.
2. **Pick:** choose photos and videos from Apple Photos.
3. **Instant preview:** the app immediately picks a theme and music and plays a preview. No choices are required first.
4. **Change only if she wants:** 换个风格 (try another style), one of four large theme buttons, length, title, music, or photo edits. Everything here can be skipped.
5. **Make:** one large button, with clear progress.
6. **Save:** preview, then one large button to save to Apple Photos through the iOS share sheet.

## Features

### Media
- Typical album: 10 to 30 photos, 2 or 3 clips of about 30 seconds, or a mix.
- Reorder by holding a photo and dragging it, with a clear instruction on the screen. No arrow buttons (my decision).
- Remove an item, with undo.
- Remember the chosen photos and clips, even after closing the app. Choosing again adds to them and skips repeats. (iPhone's picker cannot show earlier choices as ticked.)
- Photos: one-tap filters, simple adjustments (brightness, contrast, warmth), crop and resize.
- Clips: full length by default, with optional trim.

### Video output
- Aspect ratios: 16:9, 4:3, 3:4, 9:16. Show them as shapes, not just numbers.
- By default, pick the ratio that best matches her photos. She can change it.
- Low-resolution and scanned photos get gentler zooming, so they do not look blurry.
- Video size: 1080p by default. If every photo and clip in the album is smaller, the video is as small as the largest of them, but not under 720p, so words stay sharp (my decision).
- Test WeChat's length and size limits on her phone before settling the quality.
- Never cut off photos: show each one whole, inside the look's frame. Only exception: the closest moment of the zoom (see below).
- Photo duration depends on theme: about 3 seconds for lively, 4 seconds for calm.
- Length choice: 短 / 中 / 长 (short, medium, long), with medium as the default. It changes how long each photo shows, within a comfortable range. It never drops photos or cuts clips without asking.
- The preview plays live on screen, without generating the full video first.

### Text
- Optional album title at the start. Offer ready-made titles as large buttons so she can tap instead of type, e.g. 新年快乐, 全家福, 生日快乐, 美好旅行, 老友相聚. Typing her own is always possible.
- Optional small line under the title. Each look may bring its own; she can pick another, type one, or have none.
- Optional closing words at the end, chosen the same way as the title. None by default.
- Optional caption on each photo or clip.
- Must render Chinese correctly and stay readable over any image.

### Music
- At least 20 built-in tracks, mostly with a Chinese flavour, each with a preview button.
- Each theme has a default track; she can change it.
- Loop or fade music to match the video, with a fade-out at the end.
- Keep each clip's own sound, mixed under the music.
- Style: 邓丽君-era feel, folk, 民乐 and square dance. Well-known songs are usually copyrighted, so look for freely licensed tracks with a similar feel.
- Claude shortlists tracks with source and licence. I listen and approve before anything is downloaded.
- Adding her own songs is out of scope for version 1.

### Try another style
- One large 换个风格 button changes music, pacing, transitions and look together.
- It stays within the current theme and moves to that theme's next variation. The four theme buttons change the theme.
- Proposed: three variations per theme. Build one per theme first, then add the rest.
- Keep her photos, order, crops, captions and title. Provide a button to return to the previous style.

### Effects, page changes and zoom
Added at my request.
- 特效, optional: snow, petals, leaves, balloons, fireworks, confetti, hearts or stars over the whole album. Off by default. 换个风格 keeps it. The screen shows small moving samples on her own photo.
- Page changes: always a different one each time, from ten kinds. Not a choice (my decision).
- Zoom: clear, and photos take turns. In: from the normal size until the frame is outside the picture. Out: the reverse. At its largest, a photo of another shape than the video goes up to 15% further, so its edges are briefly outside (my decision). Words stay visible. Clips move in during the first 3 seconds and stay large.

### Built-in help
- A short how-to video in Simplified Chinese, bundled so it plays offline, with large on-screen text.
- Always reachable from a 帮助 button on the home screen. Add short step-by-step hints on each screen.

### Saving work
- Auto-save continuously. No save button.
- Keep only the last few albums (start with 5). Never silently delete the album she is working on.

## Themes

One tap sets transitions, pacing, colour, title style and default music.

| Theme | Label | Feel |
|---|---|---|
| Family gatherings | 家庭聚会 | Warm, soft fades |
| Friends gatherings | 朋友相聚 | Bright, lively |
| Travel | 旅行 | Open, gentle movement |
| Festivals | 节日团圆 | Festive reds and golds, joyful |

Approved designs (drawn by code in `docs/js/art.js`), three looks per theme:

- 家庭聚会: old photo album, photo wall at home, flowers.
- 朋友相聚: instant photos, colour collage, retro film.
- 旅行: postcards, map journal, mountains at dawn.
- 节日团圆: red lanterns, 福 paper-cut, fireworks and scroll.

Every photo and clip gets a page of its own, never two on one screen (my decision). An album ends at its last photo or clip. A closing screen appears only if she picks or types closing words (结尾), and none is the default (my decision). The music credit shows small for the last 3 seconds.

## Design for her

- Text follows the text size set on her iPhone (she already uses larger text), so the app does not enlarge it much again. Main buttons at least 60px high. Layouts must still work with larger text.
- High contrast. Icons always have a text label.
- One main action per screen, always in the same place.
- No hidden gestures; every gesture has a button alternative, except dragging to reorder, which is explained on the screen.
- Always show an obvious 返回 button.
- Confirm before deleting an album.
- Single taps, never swipes or pinches as the only way. Space buttons well apart and give clear feedback after every tap.

## Technical approach

- Installable web app (PWA): HTML, CSS and JavaScript or TypeScript, minimal dependencies.
- Code lives in a public GitHub repository. The name 苏姨 may appear in it.
- Proposed: a second free host as a backup. Test both from her location before the handover date.
- Proposed: a simple 检查 screen showing app version, offline file status and free storage, to help over a video call.
- Host on GitHub Pages over HTTPS. Use relative paths so it works under a repository subpath.
- Service worker caches the whole app, including all music. Show 可以离线使用了 only when every file is verified as cached.
- IndexedDB for albums and media. Request persistent storage, and handle storage-full errors.
- Generate the video on the phone with WebCodecs and Mediabunny (MPL-2.0, bundled). Chosen after a real iPhone test: 9.1 s against 25.4 s for MediaRecorder on a 25 s album, with steadier frames and a smaller file. Output must be an MP4 that Apple Photos accepts.

### iPhone risks to check

- Confirm support for each video, audio and canvas API on BOTH phones. Canvas `filter` does not work on iPhone (tested on iOS 27.0.1).
- Memory: downscale large photos on import and process items one at a time.
- Photos kept only in iCloud (Optimize iPhone Storage) probably cannot be picked offline. Never leave a disabled button unexplained: say why and what to do, and keep the photos that did load.
- Keep the screen awake while generating. If she leaves the app and generation stops, recover cleanly.
- Saving through the share sheet needs a fresh tap, so do not trigger it automatically after generation.
- Test HEIC photos, HEVC and HDR clips, and portrait rotation.
- The Home Screen app may not share storage with the browser tab. Open the installed icon while online and finish caching there.

## Build order

1. **Proof first:** on a real iPhone, make a video from 3 photos, 1 clip and 1 track, then save it to Photos in airplane mode. Do not build further until this works. Result: passed on my iPhone from the Home Screen icon; not yet run on hers.
2. Full main flow with one theme, including the instant preview. Built in `docs/` with 家庭聚会; passed on my iPhone. Saved albums and the limit of five came with it.
3. All four themes, four aspect ratios, ready-made titles, captions, 换个风格 and length choice. The choices and the 12 approved designs work on my iPhone.
4. Reordering, photo edits and clip trimming. Built: hold-and-drag, six colour looks, light, contrast, warmth, crop, and trimming. Originals are always kept. Looks good on my iPhone.
5. Auto-save and recent albums. Built: typed words are kept without confirming, a full phone or a lost storage connection no longer loses work. Looks good on my iPhone; the storage failures were only simulated.
6. Full music library. Built: 28 tracks (`MUSIC_LICENSES.md`) and a 音乐 screen where one tap plays and chooses a track. A new style brings its own music. No free track with a true 邓丽君 feel was found. Music and effects look good on my iPhone.
7. Testing with her, then simplification.
8. Help. Built: a 帮助 button on the home screen, five steps with pictures of the buttons, and answers to common questions, all offline. Still to do: record the help video once the screens are final, add it to that page, then test it offline.

## Acceptance tests

Run on my iPhone, then on hers:

- [ ] Installs to the Home Screen and opens in airplane mode
- [ ] 30 photos plus three 30-second clips finish without crashing
- [ ] Finished video plays from Apple Photos with sound in sync
- [ ] All four aspect ratios look right
- [ ] Clip sound is audible under the music
- [ ] Closing the app midway loses nothing
- [ ] A preview starts right after picking photos, with no other choices
- [ ] 换个风格 keeps her photos, order, captions and title
- [ ] The help video plays in airplane mode
- [ ] She can make an album by herself without help

## Later (do not build in version 1)

- **Her own voice over the photos:** record a short narration per photo, stored on the phone, with music lowered while she speaks. Keep the version 1 audio mixing easy to extend for this.
- Holiday greeting templates, such as Spring Festival and birthdays.

Never add: social feeds, ads, subscriptions or accounts.

## Things I need to provide

- [x] Both iPhone models (see `CLAUDE.local.md`)
- [x] Both iOS versions (see `CLAUDE.local.md`)
- [ ] Help video recording
- [ ] Approval of the music tracks Claude shortlists; record source and licence in `MUSIC_LICENSES.md`
- [x] An app icon (photos with a flower and a gold play button, chosen by me)

## Working rules for Claude Code

- After changing anything in `docs/`, run `tools/build_precache.py`, then `tests/run.sh <simulator id>`. After changing drawing or memory use, also run it with `big`. Publish only if it ends with ALL PASSED.
- Tell me early if something is not feasible on iPhone, and offer a simpler option.
- Ask before adding a dependency or expanding scope.
- Never commit family photos or videos; the repository is public. Keep personal details in `CLAUDE.local.md`.
- Never claim an iPhone feature works until it has been tested on a real device.
