import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import React from "react";
import { act, create } from "react-test-renderer";
import ts from "typescript";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
function load(file, mocks, globals) {
  const filename = path.join(root, file), module = { exports: {} }, fallback = createRequire(filename);
  const js = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(js, { module, exports: module.exports, require: (name) => name in mocks ? mocks[name] : fallback(name), console: { ...console, warn() {} }, ...globals }, { filename });
  return module.exports;
}
const host = (tree, id) => tree.root.findAll((node) => typeof node.type === "string" && node.props.testID === id)[0];
const tap = async (tree, id) => { const node = host(tree, id); assert.ok(node, id); assert.notEqual(node.props.disabled, true, id); await act(async () => node.props.onPress()); };

async function harness(options = {}) {
  const players = [], timers = new Map(), listeners = new Set(), keys = new Map(), focus = [];
  let focused = true, keyboardDismisses = 0, closes = 0, dismisses = 0;
  const appState = { currentState: "active", addEventListener: (_name, fn) => { listeners.add(fn); return { remove: () => listeners.delete(fn) }; } };
  const native = {
    View: "View", Text: "Text", Pressable: "Pressable", ScrollView: "ScrollView", ActivityIndicator: "ActivityIndicator", StatusBar: "StatusBar",
    Modal: (props) => {
      React.useEffect(() => {
        if (options.platform !== "web" || !props.visible) return;
        keys.set("keyup", (event) => { if (event.key === "Escape") props.onRequestClose(); });
        return () => keys.delete("keyup");
      }, [props.visible, props.onRequestClose]);
      return props.visible ? React.createElement("Modal", props, props.children) : null;
    },
    StyleSheet: { create: (x) => x, absoluteFill: { position: "absolute" }, absoluteFillObject: { position: "absolute" } },
    Platform: { OS: options.platform ?? "ios" }, AppState: appState,
    Keyboard: { dismiss: () => keyboardDismisses++ },
    AccessibilityInfo: { setAccessibilityFocus: (node) => focus.push(node) }, findNodeHandle: (target) => target.id,
    Linking: { canOpenURL: async () => !options.linkFailure, openURL: async () => { if (options.linkFailure) throw new Error("Cannot open"); } },
  };
  const mocks = {
    react: React, "react-native": native, "@expo/vector-icons": { Ionicons: "Ionicons" },
    "expo-image": { Image: "Image" }, "expo-linear-gradient": { LinearGradient: "LinearGradient" },
    "@/constants/theme": { Fonts: { sans: "system" } },
    "@react-navigation/native": { useIsFocused: () => focused },
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }) },
    "react-native-reanimated": { useReducedMotion: () => options.reducedMotion ?? false },
    "react-native-gesture-handler": { GestureHandlerRootView: "GestureHandlerRootView", GestureDetector: "GestureDetector", Gesture: { Pan: () => {
      const gesture = { callbacks: {}, runOnJS() { return this; }, minDistance() { return this; }, enabled(value) { this.isEnabled = value; return this; } };
      for (const name of ["onBegin", "onUpdate", "onFinalize"]) gesture[name] = function (fn) { this.callbacks[name] = fn; return this; };
      return gesture;
    } } },
    expo: { useEvent: (player, name, initial) => {
      const [value, setValue] = React.useState(initial);
      React.useEffect(() => { player.events.set(name, setValue); return () => player.events.delete(name); }, [player, name]);
      return value;
    } },
    "expo-video": { VideoView: "VideoView", useVideoPlayer: (url, setup) => {
      const player = React.useMemo(() => {
        const instance = { url, status: options.status ?? "readyToPlay", playing: false, duration: options.duration ?? 12, currentTime: 0, plays: 0, pauses: 0, events: new Map(), released: false,
          emit(name, data) { this.events.get(name)?.(data); },
          play() { assert.equal(this.released, false); this.plays++; this.playing = true; this.emit("playingChange", { isPlaying: true }); },
          pause() { assert.equal(this.released, false); this.pauses++; this.playing = false; this.emit("playingChange", { isPlaying: false }); },
        };
        setup?.(instance); players.push(instance); return instance;
      }, []);
      React.useEffect(() => () => { player.released = true; }, [player]);
      return player;
    } },
  };
  const globals = {
    setTimeout: (fn) => { const id = Symbol(); timers.set(id, fn); return id; }, clearTimeout: (id) => timers.delete(id),
    requestAnimationFrame: (fn) => { fn(); return 1; }, cancelAnimationFrame() {},
    document: { addEventListener: (name, fn) => keys.set(name, fn), removeEventListener: (name) => keys.delete(name), activeElement: null },
  };
  const viewer = load("components/exercises/ExerciseVideoViewer.tsx", mocks, globals);
  mocks["./ExerciseVideoViewer"] = viewer;
  const { ExerciseMedia } = load("components/exercises/ExerciseMedia.tsx", mocks, globals);
  const colors = { inputBackground: "#fff", background: "#fff", primaryButton: "purple", placeholder: "#666", text: "#000" };
  const mediaProps = { presentation: "fullscreen", media: { id: "clip", url: "https://example.com/clip.mp4", mime_type: "video/mp4", poster_url: "https://example.com/poster.png" }, exerciseName: "Squat", howTo: "1. Set up.\n\n2. Move with control.", colors, ...options.props };
  const element = (extra = {}) => options.direct ? React.createElement(viewer.ExerciseVideoViewer, { visible: true, url: "https://example.com/clip.mp4", exerciseName: "Squat", howTo: mediaProps.howTo, onClose: () => closes++, onDismiss: () => dismisses++, ...extra }) : React.createElement(ExerciseMedia, { ...mediaProps, ...extra });
  let tree;
  await act(async () => { tree = create(element(), { createNodeMock: (el) => ({ id: el.props.testID, focus: () => focus.push(el.props.testID), querySelectorAll: () => [] }) }); });
  return { tree, players, timers, focus, keys, element, get keyboardDismisses() { return keyboardDismisses; }, get closes() { return closes; }, get dismisses() { return dismisses; },
    open: () => tap(tree, "exercise-watch-demo"), tap: (id) => tap(tree, id),
    update: async (props = {}) => { await act(async () => tree.update(element(props))); },
    blur: async () => { focused = false; await act(async () => tree.update(element())); },
    appState: async (state) => { appState.currentState = state; await act(async () => { for (const fn of listeners) fn(state); }); },
    emit: async (name, data) => { await act(async () => { const player = players.at(-1); if (name === "statusChange") player.status = data.status; if (name === "timeUpdate") player.currentTime = data.currentTime; player.emit(name, data); }); },
    unmount: async () => { await act(async () => tree.unmount()); assert.equal(listeners.size, 0); assert.equal(timers.size, 0); },
  };
}

test("fullscreen is opt-in, opens one contained player, and resets preferences on reopening", async () => {
  const h = await harness();
  assert.equal(h.players.length, 0);
  assert.equal(h.tree.root.findAllByType("Pressable").length, 1);
  assert.equal(h.tree.root.findAllByType("Image").length, 0);
  assert.equal(host(h.tree, "exercise-demo-status"), undefined);
  assert.equal(host(h.tree, "exercise-watch-demo").findByType("Text").children.join(""), "Watch demo");
  await h.open();
  assert.equal(h.keyboardDismisses, 1);
  assert.equal(h.players.length, 1);
  const player = h.players[0], video = host(h.tree, "exercise-video-player");
  assert.equal(video.props.contentFit, "contain");
  assert.equal(video.props.style.width, "100%"); assert.equal(video.props.style.height, "100%");
  assert.equal(video.props.nativeControls, false);
  assert.equal(video.props.fullscreenOptions.enable, false);
  assert.equal(video.props.playsInline, true);
  assert.equal(player.loop, true);
  assert.equal(player.muted, true);
  assert.equal(player.playbackRate, 1);
  assert.equal(player.timeUpdateEventInterval, 0.25);
  assert.equal(player.staysActiveInBackground, false);
  assert.equal(player.playing, true);
  await h.tap("exercise-video-mute"); await h.tap("exercise-video-speed");
  assert.equal(player.muted, false); assert.equal(player.playbackRate, 0.5);
  await h.tap("exercise-video-close");
  assert.equal(player.released, true);
  assert.equal(host(h.tree, "exercise-video-viewer"), undefined);
  assert.ok(host(h.tree, "exercise-watch-demo"));
  await h.open();
  assert.equal(h.players.length, 2);
  assert.equal(h.players[1].muted, true); assert.equal(h.players[1].playbackRate, 1); assert.equal(h.players[1].currentTime, 0);
  await h.unmount(); assert.equal(h.players[1].released, true);
});

test("play, surface pause, real progress, speed and replay follow player state", async () => {
  const h = await harness(); await h.open();
  const player = h.players[0];
  await h.tap("exercise-video-surface"); assert.equal(player.playing, false);
  assert.equal(host(h.tree, "exercise-video-play-pause").props.accessibilityLabel, "Play video");
  await h.tap("exercise-video-play-pause"); assert.equal(player.playing, true);
  await h.emit("timeUpdate", { currentTime: 7 });
  assert.equal(host(h.tree, "exercise-video-seek").props.accessibilityValue.now, 7);
  await h.tap("exercise-video-replay"); assert.equal(player.currentTime, 0);
  assert.equal(host(h.tree, "exercise-video-seek").props.accessibilityValue.now, 0);
  await h.unmount();
});

test("instructions preserve text, pause, and Android Back closes panel before viewer", async () => {
  const h = await harness({ platform: "android" }); await h.open();
  await h.emit("timeUpdate", { currentTime: 4 });
  await h.tap("exercise-video-instructions");
  assert.equal(h.players[0].playing, false);
  assert.equal(h.tree.root.findAllByType("View").find((node) => node.props["aria-hidden"] === true)?.props.importantForAccessibility, "no-hide-descendants");
  assert.ok(h.tree.root.findAllByType("Text").some((node) => node.props.children === "1. Set up.\n\n2. Move with control."));
  await act(async () => h.tree.root.findByType("Modal").props.onRequestClose());
  assert.equal(host(h.tree, "exercise-video-instructions-close"), undefined);
  assert.equal(h.players[0].playing, false); assert.equal(h.players[0].currentTime, 4);
  await act(async () => h.tree.root.findByType("Modal").props.onRequestClose());
  assert.equal(h.players[0].released, true);
  assert.ok(h.focus.includes("exercise-watch-demo"));
  await h.unmount();
});

test("missing instructions hide their action; background and focus loss cannot restart playback", async () => {
  const h = await harness({ props: { howTo: undefined } }); await h.open();
  assert.equal(host(h.tree, "exercise-video-instructions"), undefined);
  const player = h.players[0], plays = player.plays;
  await h.appState("background"); assert.equal(player.playing, false);
  await h.appState("active"); assert.equal(player.plays, plays);
  await h.tap("exercise-video-play-pause"); assert.equal(player.plays, plays + 1);
  await h.blur(); assert.equal(player.released, true);
  assert.equal(host(h.tree, "exercise-video-viewer"), undefined);
  await h.unmount();
});

test("slow, failed and retried players release their resources and keep Close available", async () => {
  const h = await harness({ status: "loading" }); await h.open();
  assert.ok(host(h.tree, "exercise-video-loading"));
  assert.ok(host(h.tree, "exercise-video-close"));
  assert.equal(h.players[0].plays, 0);
  await act(async () => { [...h.timers.values()][0](); });
  assert.ok(host(h.tree, "exercise-video-error"));
  await h.emit("statusChange", { status: "readyToPlay" }); assert.equal(h.players[0].plays, 0);
  await h.tap("exercise-video-retry"); assert.equal(h.players[0].released, true);
  await h.emit("statusChange", { status: "error" }); assert.ok(host(h.tree, "exercise-video-error"));
  await h.tap("exercise-video-close"); assert.equal(h.players[1].released, true);
  await h.unmount();
});

test("seeking clamps position, preserves paused state, and never resumes after backgrounding", async () => {
  const h = await harness(); await h.open();
  const player = h.players[0];
  await act(async () => host(h.tree, "exercise-video-seek").props.onLayout({ nativeEvent: { layout: { width: 100 } } }));
  const gesture = () => h.tree.root.findByType("GestureDetector").props.gesture.callbacks;
  await act(async () => gesture().onBegin({ x: 50 })); assert.equal(player.currentTime, 6); assert.equal(player.playing, false);
  await act(async () => gesture().onUpdate({ x: 150 })); assert.equal(player.currentTime, 12);
  await act(async () => gesture().onFinalize()); assert.equal(player.playing, true);
  await h.tap("exercise-video-play-pause");
  await act(async () => { gesture().onBegin({ x: -10 }); gesture().onFinalize(); });
  assert.equal(player.currentTime, 0); assert.equal(player.playing, false);
  await h.tap("exercise-video-play-pause");
  await act(async () => gesture().onBegin({ x: 50 }));
  await h.appState("background");
  await act(async () => gesture().onFinalize()); assert.equal(player.playing, false);
  await h.unmount();
});

test("source changes release the old player and clear the open viewer", async () => {
  const h = await harness(); await h.open();
  await h.update({ media: { id: "new", url: "https://example.com/other.mp4", mime_type: "video/mp4" } });
  assert.equal(h.players[0].released, true); assert.equal(h.players.length, 1);
  assert.equal(host(h.tree, "exercise-video-viewer"), undefined);
  await h.unmount();
});

test("web Escape dismisses instructions first and keyboard seeking uses player time", async () => {
  const h = await harness({ platform: "web" }); await h.open();
  await act(async () => host(h.tree, "exercise-video-seek").props.onKeyDown({ key: "ArrowRight", preventDefault() {} }));
  assert.equal(h.players[0].currentTime, 5);
  await h.tap("exercise-video-instructions");
  const escape = () => { const event = { key: "Escape", preventDefault() {}, stopPropagation() {} }; h.keys.get("keydown")?.(event); h.keys.get("keyup")?.(event); };
  await act(async () => escape()); assert.equal(host(h.tree, "exercise-video-instructions-close"), undefined);
  assert.ok(host(h.tree, "exercise-video-viewer")); assert.equal(h.players[0].released, false);
  await act(async () => escape()); assert.equal(h.players[0].released, true);
  await h.unmount(); assert.equal(h.keys.size, 0);
});

test("paused repeated keyboard and accessibility seeks update the displayed time immediately", async () => {
  const h = await harness({ platform: "web", duration: 30 }); await h.open();
  await h.emit("timeUpdate", { currentTime: 7 });
  await h.tap("exercise-video-play-pause");
  for (const target of [12, 17]) {
    await act(async () => host(h.tree, "exercise-video-seek").props.onKeyDown({ key: "ArrowRight", preventDefault() {} }));
    assert.equal(h.players[0].currentTime, target);
    assert.equal(host(h.tree, "exercise-video-seek").props.accessibilityValue.now, target);
    assert.equal(host(h.tree, "exercise-video-seek").props["aria-valuenow"], target);
  }
  await act(async () => host(h.tree, "exercise-video-seek").props.onAccessibilityAction({ nativeEvent: { actionName: "increment" } }));
  assert.equal(host(h.tree, "exercise-video-seek").props.accessibilityValue.now, 22);
  assert.equal(h.players[0].playing, false);
  await h.emit("timeUpdate", { currentTime: 22 });
  assert.equal(host(h.tree, "exercise-video-seek").props.accessibilityValue.now, 22);
  await h.unmount();
});

test("no-video and external links retain their existing behavior", async () => {
  const absent = await harness({ props: { media: null, demoVideoUrl: undefined } });
  assert.equal(host(absent.tree, "exercise-watch-demo"), undefined); assert.equal(absent.players.length, 0); await absent.unmount();
  const external = await harness({ props: { media: null, demoVideoUrl: "https://example.com/watch" } });
  await external.open(); assert.equal(external.players.length, 0); assert.equal(host(external.tree, "exercise-video-viewer"), undefined); await external.unmount();
});

test("native accessibility ranges round fractional timestamps without rounding playback", async () => {
  for (const platform of ["ios", "android"]) {
    const h = await harness({ platform, duration: 12.581 }); await h.open();
    await h.emit("timeUpdate", { currentTime: 0.250048631 });
    const slider = host(h.tree, "exercise-video-seek");
    assert.equal(slider.props.accessibilityValue.max, 13);
    assert.equal(slider.props.accessibilityValue.now, 0);
    assert.equal(slider.props["aria-valuemax"], 13);
    assert.equal(slider.props["aria-valuenow"], 0);
    assert.equal(h.players[0].currentTime, 0.250048631);
    await h.emit("timeUpdate", { currentTime: 7.913 });
    assert.equal(host(h.tree, "exercise-video-seek").props.accessibilityValue.now, 7);
    await h.unmount();
  }
});
