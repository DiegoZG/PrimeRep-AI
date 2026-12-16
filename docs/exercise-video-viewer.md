# Full-screen exercise demonstrations

Exercise detail opts into a full-screen, video-first player when Watch demo is tapped. The exercise name comes first, with one compact Watch demo action alongside the type badge. The old 220-point preview, decorative play icon and availability badge are removed from detail. The action has a 48-point minimum touch target and the metadata row wraps when space is limited. Unavailable videos use a quiet text label; external links retain Open demo and retry behavior.

The detail page stays mounted, preserving its scroll position and unsent question draft. Workout exercise information retains its existing inline player.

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

The focused suite passes 48 tests. It covers the real components with player/native boundaries mocked: one-player ownership, preferences, instructions, loading/error/timeout/retry, background/blur, source reset, seeking and displayed position, accessible values (including fractional native timestamps), external links, and default inline behavior. The web Modal mock includes its actual keyup Escape contract to guard against dismissing both layers with one key press.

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

## iOS simulator evidence

Tested on an iPhone 16e simulator running iOS 18.5 with Expo Go SDK 54 and Maestro 2.4.0. The isolated preview mounts the real `ExerciseMedia` and `ExerciseVideoViewer` components with the same technical clips used for browser verification. This tests the native player and overlays; it does not claim a signed-in exercise-detail navigation pass or validate exercise technique.

The first simulator run exposed a Fabric crash when fractional playback timestamps reached the native accessibility range (`Loss of precision during arithmetic conversion`). Native range values now use integers while playback and web ARIA values retain their precision. A regression covers fractional duration/current time on both native platforms; the fixed iOS player runs and advances normally.

Native checks passed for playback progress, pause/play, mute and speed control state, replay, instructions and their paused return, closing/reopening with default mute/speed, paused touch seeking to 0:03, and returning from the background without automatically resuming. Portrait, landscape and square clips render completely with the controls clear of the notch and home indicator at default text size. A missing source shows the error state, retry returns safely to the same error, and Close remains usable.

| Native player | Native instructions | Native landscape |
| --- | --- | --- |
| ![iPhone paused portrait fixture](screenshots/exercise-video-fullscreen/ios-portrait-paused.png) | ![iPhone instructions panel](screenshots/exercise-video-fullscreen/ios-instructions.png) | ![iPhone complete landscape fixture](screenshots/exercise-video-fullscreen/ios-landscape-paused.png) |

Additional native captures: [paused touch seek](screenshots/exercise-video-fullscreen/ios-seek-paused.png), [foreground remains paused](screenshots/exercise-video-fullscreen/ios-foreground-paused.png), [square](screenshots/exercise-video-fullscreen/ios-square-paused.png), [missing source](screenshots/exercise-video-fullscreen/ios-error.png).

## Full native app navigation

Verified the actual app on a separate iPhone 16e / iOS 18.5 simulator named `PrimeRep Video Detail QA`, using the installed PrimeRep development build and this feature branch's Metro bundle. An isolated API and disposable copy of the fixture database supplied the test account and `Foundation Fixture 201`; the normal application database was not migrated or modified.

Signed in and navigated through Explore search to the actual exercise-detail route. From that screen, Maestro verified Watch demo opens the full-screen viewer, time advances, pause works, the exercise name remains visible, instructions use the exercise's content, closing instructions keeps playback paused, and Close returns to the same exercise detail with the viewer dismissed. The video is still a synthetic technical clip, not an exercise demonstration. The initial search automation needed adjustment because Maestro's generic iOS keyboard dismissal tapped a program card; the detail-to-viewer assertions then passed in full.

| Actual exercise detail | Viewer opened from detail | Returned to detail |
| --- | --- | --- |
| ![Native exercise detail](screenshots/exercise-video-fullscreen/ios-app-exercise-detail.png) | ![Native viewer from exercise detail](screenshots/exercise-video-fullscreen/ios-app-exercise-player.png) | ![Native return to detail](screenshots/exercise-video-fullscreen/ios-app-exercise-returned.png) |

The compact action was also checked in native light and [dark mode](screenshots/exercise-video-fullscreen/ios-app-exercise-dark.png), and the complete detail → video → detail flow was rerun after the layout change. At maximum accessibility text size after a cold launch, the action wraps onto its own row, remains fully reachable by scrolling, and opens/closes the viewer successfully ([capture](screenshots/exercise-video-fullscreen/ios-app-exercise-large-text.png)).

## Remaining release checks

Before release, run the full seeded catalog-pagination flow and complete the remaining device checks. Physical iPhone and Android playback, VoiceOver/TalkBack, native focus entry/restoration and all viewer controls at maximum native text size still need verification. The component preview did not use the application API; the full-app pass used only the disposable fixture API/database.

- Verify hardware Back/accessibility escape and large text on small screens.
- Verify no audible output after dismissal on physical devices.
- Verify returning to signed-in detail preserves its scroll/Q&A draft and the workout information sheet remains inline.

No backend, API, database, permission or dependency changes are required. Ship through the normal frontend release process after the remaining release checks.
