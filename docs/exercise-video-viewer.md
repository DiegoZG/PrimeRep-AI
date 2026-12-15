# Full-screen exercise demonstrations

Exercise detail opts into a full-screen, video-first player when Play demo is tapped. The detail page stays mounted, preserving its scroll position and unsent question draft. Workout exercise information retains its existing inline player.

The viewer preserves the complete source frame on black, with safe-area-aware Close, mute, half/normal speed, replay, How to perform, play/pause and seeking controls. Videos start muted at normal speed and loop. Instructions use the existing mapped `howTo` content, pause playback, and leave it paused on dismissal. Empty instructions omit the action. Android Back and web Escape dismiss instructions before closing the viewer.

Opening is explicit. Backgrounding pauses without automatic resume; blur, source changes and closing release playback. Retry owns a fresh player. Loading retains the poster and the existing 20-second timeout. Non-playable external links and unavailable demos keep their existing behavior. No media is generated, published or downloaded by this feature.

## Verification

Run from the frontend checkout:

```sh
node --test scripts/test-exercise-video-viewer.mjs scripts/test-exercise-foundation.mjs scripts/test-exercise-detail-ui.mjs
npm run typecheck
npm run lint
UI_AUDIT_ROOTS=components/exercises node scripts/audit-ui-actions.mjs
npm run test:audit-ui-actions
git diff --check
```

The focused suite passes 47 tests. It covers the real components with player/native boundaries mocked: one-player ownership, preferences, instructions, loading/error/timeout/retry, background/blur, source reset, seeking and displayed position, accessible values, external links, and default inline behavior. The web Modal mock includes its actual keyup Escape contract to guard against dismissing both layers with one key press.

The previous detail suite had two historical byte-comparison failures on the implementation base, before this feature. Shared-caller and untouched-file comparisons now use base `3db343f`; original historical rendering/controller comparisons remain. Media byte-freezing is replaced by default-inline and opt-in viewer behavior tests.

Typecheck and Expo export for iOS, Android and web pass. Lint has no errors and retains two existing hook-dependency warnings outside this feature. The exercise-component interaction audit and its self-tests pass. The whole-app interaction audit still reports 11 findings in unchanged onboarding, subscription, settings and workout files; those are not fixed here.

## Browser evidence

An isolated Expo preview mounts the actual ExerciseMedia and viewer components, without authenticating, contacting the app API or changing workout/account data. It uses generated H.264 color-bar clips with audio, explicitly labeled technical fixtures rather than exercise demonstrations.

Actual browser checks covered playback, pause, 0.5× speed, paused keyboard seeking, instructions, one-step Escape dismissal, restored trigger focus, error/retry, and zero remaining video elements after close. Portrait, landscape and square source frames were checked at phone width; tablet-width controls were also inspected. Video bounds were verified against the viewport, with `object-fit: contain`. Interactive player buttons measured 48×48 CSS pixels. While instructions are open, the player controls are absent from the browser accessibility tree; the seek control reports its real current value.

These are browser screenshots, not native screenshots:

| Portrait | Instructions | Landscape |
| --- | --- | --- |
| ![Paused portrait fixture](screenshots/exercise-video-fullscreen/web-portrait-paused.jpg) | ![Paused instructions panel](screenshots/exercise-video-fullscreen/web-instructions.jpg) | ![Complete landscape fixture](screenshots/exercise-video-fullscreen/web-landscape-paused.jpg) |

Additional captures: [square](screenshots/exercise-video-fullscreen/web-square-paused.jpg), [error](screenshots/exercise-video-fullscreen/web-error.jpg), [tablet width](screenshots/exercise-video-fullscreen/web-tablet-paused.jpg).

## Native release checks still required

The booted iPhone simulator does not have Expo Go available for this isolated preview. No native playback, physical-iPhone, Android, VoiceOver/TalkBack or maximum-native-text pass is claimed. Before release, run the updated seeded exercise-foundation flow against a disposable fixture and the current development build, then verify:

- Full-frame native video rendering, overlay touches, Close during loading/error, replay, speed, mute and seeking.
- Instructions, hardware Back/accessibility escape, focus entry/restoration, notch/home-indicator clearance and large text on small screens.
- Background/foreground, repeated opening/closing, source changes, and no audio after dismissal.
- Returning to detail preserves its scroll/Q&A draft; the workout information sheet remains inline.

No backend, API, database, permission or dependency changes are required. Merge through the normal frontend release process after the outstanding native checks.
