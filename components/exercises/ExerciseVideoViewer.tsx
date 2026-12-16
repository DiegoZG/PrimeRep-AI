import { Ionicons } from "@expo/vector-icons";
import { useEvent } from "expo";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, AppState, findNodeHandle, Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Fonts } from "@/constants/theme";

export function focusVideoControl(target: View | null) {
  if (!target) return;
  if (Platform.OS === "web") target.focus();
  else {
    const node = findNodeHandle(target);
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  }
}

interface Props {
  visible: boolean;
  url: string;
  poster?: string;
  exerciseName: string;
  howTo?: string;
  onClose: () => void;
  onDismiss: () => void;
}

export function ExerciseVideoViewer({ visible, onDismiss, ...props }: Props) {
  const reducedMotion = useReducedMotion();
  const previouslyVisible = useRef(false);
  const requestCloseRef = useRef<(() => void) | null>(null);
  const initialFocusRef = useRef<View>(null);
  useEffect(() => {
    if (previouslyVisible.current && !visible && Platform.OS !== "ios") onDismiss();
    previouslyVisible.current = visible;
  }, [visible, onDismiss]);
  return <Modal visible={visible} presentationStyle="fullScreen" animationType={reducedMotion ? "none" : "fade"}
    statusBarTranslucent navigationBarTranslucent onShow={() => focusVideoControl(initialFocusRef.current)}
    onRequestClose={() => requestCloseRef.current ? requestCloseRef.current() : props.onClose()} onDismiss={onDismiss}>
    {visible ? <ViewerSession {...props} requestCloseRef={requestCloseRef} initialFocusRef={initialFocusRef} /> : null}
  </Modal>;
}

type SessionProps = Omit<Props, "visible" | "onDismiss"> & {
  requestCloseRef: React.RefObject<(() => void) | null>;
  initialFocusRef: React.RefObject<View | null>;
};

function ViewerSession(props: SessionProps) {
  const [attempt, setAttempt] = useState(0);
  const [muted, setMuted] = useState(true);
  const [speed, setSpeed] = useState(1);
  return <VideoSession key={attempt} {...props} muted={muted} speed={speed}
    onMute={() => setMuted((value) => !value)} onSpeed={() => setSpeed((value) => value === 1 ? 0.5 : 1)}
    onRetry={() => setAttempt((value) => value + 1)} />;
}

function VideoSession({ url, poster, exerciseName, howTo, onClose, muted, speed, onMute, onSpeed, onRetry, requestCloseRef, initialFocusRef }: SessionProps & {
  muted: boolean; speed: number; onMute: () => void; onSpeed: () => void; onRetry: () => void;
}) {
  const insets = useSafeAreaInsets();
  const player = useVideoPlayer(url, (instance) => {
    instance.loop = true;
    instance.muted = muted;
    instance.playbackRate = speed;
    instance.staysActiveInBackground = false;
    instance.timeUpdateEventInterval = 0.25;
  });
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  const time = useEvent(player, "timeUpdate");
  const source = useEvent(player, "sourceLoad");
  const currentTime = time?.currentTime ?? player.currentTime;
  const loadedDuration = source?.duration ?? player.duration;
  const duration = Number.isFinite(loadedDuration) && loadedDuration > 0 ? loadedDuration : 0;
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [timedOut, setTimedOut] = useState(false);
  const [firstFrame, setFirstFrame] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [seekPosition, setSeekPosition] = useState<number | null>(null);
  const autoStarted = useRef(false);
  const resumeAfterSeek = useRef(false);
  const seeking = useRef(false);
  const trackWidth = useRef(1);
  const rootRef = useRef<View>(null);
  const instructionRef = useRef<View>(null);
  const instructionCloseRef = useRef<View>(null);
  const instructionTriggerRef = useRef<View>(null);
  const failed = status === "error" || timedOut;
  const ready = status === "readyToPlay" && !failed;
  const canPlay = ready && foreground && !instructionsOpen;
  const canPlayRef = useRef(canPlay);
  canPlayRef.current = canPlay;
  const position = seekPosition ?? (Number.isFinite(currentTime) ? currentTime : 0);
  // Fabric's native accessibility range expects integers, unlike video timestamps.
  const accessibleDuration = Platform.OS === "web" ? duration : Math.ceil(duration);
  const accessiblePosition = Platform.OS === "web" ? Math.min(position, duration) : Math.floor(Math.min(position, duration));

  useEffect(() => { if (!seeking.current && time) setSeekPosition(null); }, [time]);

  useEffect(() => { player.muted = muted; }, [muted, player]);
  useEffect(() => { player.playbackRate = speed; }, [speed, player]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setForeground(state === "active");
      if (state !== "active") {
        autoStarted.current = true;
        resumeAfterSeek.current = false;
        canPlayRef.current = false;
        player.pause();
      }
    });
    return () => subscription.remove();
  }, [player]);
  useEffect(() => {
    if (canPlay && !autoStarted.current) {
      autoStarted.current = true;
      player.play();
    }
    if (failed) player.pause();
  }, [canPlay, failed, player]);
  useEffect(() => {
    if (status !== "loading" && status !== "idle") return;
    const timer = setTimeout(() => { player.pause(); setTimedOut(true); }, 20000);
    return () => clearTimeout(timer);
  }, [player, status]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => focusVideoControl(initialFocusRef.current));
    return () => cancelAnimationFrame(frame);
  }, [initialFocusRef]);
  const togglePlayback = useCallback(() => {
    if (!canPlay) return;
    autoStarted.current = true;
    if (player.playing) player.pause(); else player.play();
  }, [canPlay, player]);
  const closeInstructions = useCallback(() => {
    setInstructionsOpen(false);
    requestAnimationFrame(() => focusVideoControl(instructionTriggerRef.current));
  }, []);
  const dismiss = useCallback(() => {
    if (instructionsOpen) closeInstructions();
    else { player.pause(); onClose(); }
  }, [closeInstructions, instructionsOpen, onClose, player]);
  useEffect(() => {
    requestCloseRef.current = dismiss;
    return () => { requestCloseRef.current = null; };
  }, [dismiss, requestCloseRef]);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === " " && !instructionsOpen && !(event.target as HTMLElement)?.closest("button, input, textarea, [role='button'], [role='slider']")) {
        event.preventDefault(); togglePlayback();
      }
      if (event.key === "Tab") {
        const scope = (instructionsOpen ? instructionRef.current : rootRef.current) as unknown as HTMLElement | null;
        const targets = scope?.querySelectorAll<HTMLElement>("button:not(:disabled), [tabindex='0']");
        if (!targets?.length) return;
        const first = targets[0], last = targets[targets.length - 1];
        if (event.shiftKey && (document.activeElement === first || !scope?.contains(document.activeElement))) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !scope?.contains(document.activeElement))) {
          event.preventDefault(); first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [instructionsOpen, togglePlayback]);

  const seekTo = useCallback((value: number) => {
    const next = Math.max(0, Math.min(duration, value));
    player.currentTime = next;
    setSeekPosition(next);
  }, [duration, player]);
  const seekGesture = useMemo(() => Gesture.Pan().runOnJS(true).minDistance(0).enabled(canPlay && duration > 0)
    .onBegin((event) => {
      seeking.current = true;
      resumeAfterSeek.current = player.playing;
      player.pause();
      seekTo(event.x / trackWidth.current * duration);
    })
    .onUpdate((event) => seekTo(event.x / trackWidth.current * duration))
    .onFinalize(() => {
      seeking.current = false;
      if (resumeAfterSeek.current && canPlayRef.current) player.play();
      resumeAfterSeek.current = false;
    }), [canPlay, duration, player, seekTo]);

  function showInstructions() {
    autoStarted.current = true;
    resumeAfterSeek.current = false;
    player.pause();
    setInstructionsOpen(true);
    requestAnimationFrame(() => focusVideoControl(instructionCloseRef.current));
  }

  return <GestureHandlerRootView style={styles.screen}>
    <StatusBar barStyle="light-content" />
    <View ref={rootRef} testID="exercise-video-viewer" style={styles.screen} accessibilityViewIsModal
      onAccessibilityEscape={dismiss}>
      <View style={StyleSheet.absoluteFill} accessibilityElementsHidden={instructionsOpen}
        aria-hidden={instructionsOpen}
        importantForAccessibility={instructionsOpen ? "no-hide-descendants" : "auto"}>
        <VideoView testID="exercise-video-player" player={player} style={styles.video} contentFit="contain"
          nativeControls={false} fullscreenOptions={{ enable: false }} allowsPictureInPicture={false} playsInline
          accessible={false} onFirstFrameRender={() => setFirstFrame(true)} />
        {!firstFrame && poster && !posterFailed ? <Image testID="exercise-video-poster" source={{ uri: poster }} style={styles.video}
          contentFit="contain" accessible={false} onError={() => setPosterFailed(true)} /> : null}
        <Pressable testID="exercise-video-surface" style={StyleSheet.absoluteFill} accessible={false} tabIndex={-1}
          disabled={!canPlay} accessibilityState={{ disabled: !canPlay }} onPress={togglePlayback} />
        <LinearGradient colors={["rgba(0,0,0,0.65)", "transparent"]} style={styles.topScrim} pointerEvents="none" />
        <LinearGradient colors={["transparent", "rgba(0,0,0,0.9)"]} style={styles.bottomScrim} pointerEvents="none" />
        <View style={[styles.top, { top: insets.top + 8 }]}>
          <Control controlRef={initialFocusRef} id="exercise-video-close" label="Close exercise video" icon="close" onPress={dismiss} />
        </View>
        {!ready && !failed ? <View style={styles.message} pointerEvents="none"><ActivityIndicator testID="exercise-video-loading" color="#FFFFFF" />
          <Text style={styles.text}>Loading demo…</Text></View> : null}
        {failed ? <View style={styles.message} pointerEvents="box-none"><Text testID="exercise-video-error" accessibilityRole="alert" style={styles.text}>
          The demo couldn’t play. Close the video to read the instructions.</Text>
          <Pressable testID="exercise-video-retry" accessibilityRole="button" accessibilityLabel="Retry exercise video" onPress={onRetry} style={styles.retry}>
            <Text style={styles.text}>Retry video</Text></Pressable></View> : null}
        <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 12) }]} pointerEvents="box-none">
          <View style={styles.captionRow} pointerEvents="box-none">
            <ScrollView style={styles.titleArea} contentContainerStyle={styles.titleContent}>
              <Text style={styles.title} accessibilityRole="header">{exerciseName}</Text>
            </ScrollView>
            <View style={styles.rail}>
              <Control id="exercise-video-mute" label={muted ? "Unmute video" : "Mute video"} icon={muted ? "volume-mute" : "volume-high"} onPress={onMute} disabled={instructionsOpen} />
              <Control id="exercise-video-speed" label={speed === 1 ? "Play at half speed" : "Play at normal speed"} text={`${speed}×`} onPress={onSpeed} disabled={instructionsOpen} />
              <Control id="exercise-video-replay" label="Replay video" icon="refresh" disabled={!canPlay} onPress={() => { seekTo(0); player.play(); }} />
              {howTo?.trim() ? <Control controlRef={instructionTriggerRef} id="exercise-video-instructions" label="How to perform" icon="reader-outline" onPress={showInstructions} disabled={instructionsOpen} /> : null}
            </View>
          </View>
          <View style={styles.playbackRow}>
            <Control id="exercise-video-play-pause" label={isPlaying ? "Pause video" : "Play video"} icon={isPlaying ? "pause" : "play"} onPress={togglePlayback} disabled={!canPlay} />
            <Text style={styles.time} testID="exercise-video-time">{formatTime(position)} / {duration ? formatTime(duration) : "–:––"}</Text>
          </View>
          <GestureDetector gesture={seekGesture}>
            <View testID="exercise-video-seek" style={styles.seekTarget} accessible={!instructionsOpen} accessibilityRole="adjustable"
              accessibilityLabel="Video position" accessibilityValue={{ min: 0, max: accessibleDuration, now: accessiblePosition, text: `${formatTime(position)} of ${formatTime(duration)}` }}
              aria-valuemin={0} aria-valuemax={accessibleDuration} aria-valuenow={accessiblePosition} aria-valuetext={`${formatTime(position)} of ${formatTime(duration)}`}
              aria-disabled={!canPlay || !duration}
              accessibilityState={{ disabled: !canPlay || !duration }} tabIndex={instructionsOpen || !canPlay || !duration ? -1 : 0}
              accessibilityActions={[{ name: "increment", label: "Forward five seconds" }, { name: "decrement", label: "Back five seconds" }]}
              onAccessibilityAction={(event) => { if (canPlay && duration) seekTo(position + (event.nativeEvent.actionName === "increment" ? 5 : -5)); }}
              {...(Platform.OS === "web" ? { onKeyDown: (event: { key: string; preventDefault: () => void }) => {
                if (canPlay && duration && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
                  event.preventDefault(); seekTo(position + (event.key === "ArrowRight" ? 5 : -5));
                }
              } } : {})}
              onLayout={(event) => { trackWidth.current = Math.max(1, event.nativeEvent.layout.width); }}>
              <View style={styles.track}><View style={[styles.progress, { width: `${duration ? Math.min(100, Math.max(0, position / duration * 100)) : 0}%` }]} /></View>
            </View>
          </GestureDetector>
        </View>
      </View>
      {instructionsOpen ? <View style={styles.sheetBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} tabIndex={-1} onPress={closeInstructions} />
        <View ref={instructionRef} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16), marginTop: insets.top + 16 }]}
          accessibilityViewIsModal onAccessibilityEscape={closeInstructions}>
          <View style={styles.sheetHeader}><Text style={styles.sheetTitle} accessibilityRole="header">How to perform</Text>
            <Control controlRef={instructionCloseRef} id="exercise-video-instructions-close" label="Close instructions" icon="close" onPress={closeInstructions} /></View>
          <ScrollView contentContainerStyle={styles.instructions}><Text style={styles.text}>{howTo}</Text></ScrollView>
        </View>
      </View> : null}
    </View>
  </GestureHandlerRootView>;
}

function Control({ controlRef, id, label, icon, text, onPress, disabled = false }: {
  controlRef?: React.Ref<View>; id: string; label: string; icon?: React.ComponentProps<typeof Ionicons>["name"];
  text?: string; onPress: () => void; disabled?: boolean;
}) {
  return <Pressable ref={controlRef} testID={id} accessibilityRole="button" accessibilityLabel={label}
    disabled={disabled} accessibilityState={{ disabled }} onPress={onPress}
    style={({ pressed }) => [styles.control, { opacity: disabled ? 0.45 : pressed ? 0.7 : 1 }]}>
    {icon ? <Ionicons name={icon} size={24} color="#FFFFFF" /> : <Text style={styles.controlText}>{text}</Text>}
  </Pressable>;
}

function formatTime(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000000" },
  video: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  top: { position: "absolute", left: 16, zIndex: 2 },
  topScrim: { position: "absolute", top: 0, left: 0, right: 0, height: 120 },
  bottomScrim: { position: "absolute", bottom: 0, left: 0, right: 0, height: "48%" },
  bottom: { position: "absolute", bottom: 0, left: 0, right: 0, paddingHorizontal: 16, maxHeight: "70%" },
  captionRow: { flexDirection: "row", alignItems: "flex-end", gap: 16, flexShrink: 1 },
  titleArea: { flex: 1, maxHeight: 160 },
  titleContent: { justifyContent: "flex-end", flexGrow: 1 },
  title: { fontFamily: Fonts.sans, fontSize: 22, lineHeight: 30, fontWeight: "700", color: "#FFFFFF", paddingVertical: 8 },
  rail: { gap: 12 },
  control: { minWidth: 48, minHeight: 48, borderRadius: 24, padding: 10, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  controlText: { fontFamily: Fonts.sans, color: "#FFFFFF", fontSize: 16, fontWeight: "600" },
  playbackRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 16 },
  time: { fontFamily: Fonts.sans, color: "#FFFFFF", fontSize: 14, fontVariant: ["tabular-nums"], flexShrink: 1 },
  seekTarget: { height: 44, justifyContent: "center" },
  track: { height: 3, backgroundColor: "rgba(255,255,255,0.35)", borderRadius: 2, overflow: "hidden" },
  progress: { height: 3, backgroundColor: "#FFFFFF" },
  message: { ...StyleSheet.absoluteFillObject, justifyContent: "center", alignItems: "center", gap: 16, paddingHorizontal: 32, paddingVertical: 100 },
  text: { fontFamily: Fonts.sans, color: "#FFFFFF", fontSize: 16, lineHeight: 25, flexShrink: 1 },
  retry: { padding: 12, minHeight: 48, borderRadius: 12, backgroundColor: "#353535", justifyContent: "center" },
  sheetBackdrop: { ...StyleSheet.absoluteFillObject, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: { maxHeight: "75%", backgroundColor: "#191919", borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20 },
  sheetHeader: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  sheetTitle: { fontFamily: Fonts.sans, color: "#FFFFFF", fontWeight: "700", fontSize: 20, flex: 1 },
  instructions: { paddingBottom: 20 },
});
