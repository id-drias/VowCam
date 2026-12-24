'use client';

import { Camera as CameraIcon, Image as ImageIcon, Mic, RefreshCw, Upload, Video, Volume2, VolumeX, Zap, ZapOff } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useCamera, type Facing } from '@/client/camera/use-camera';
import { canRecord, useRecorder } from '@/client/camera/use-recorder';
import { useZoom } from '@/client/camera/use-zoom';
import { openFilmLab } from '@/client/film/film-lab';
import { isAppleTouch } from '@/client/gallery/save';
import { useBrowserFact } from '@/client/use-browser-fact';
import { useSetting } from '@/client/use-setting';
import { useGuestContext } from '../context';
import { VoiceNote } from '../voice-note';
import { BodyButton, FinderFrame, FinderToggle, ModeButton, ShutterButton } from './controls';
import { ExposureCounter, ThumbWheel } from './counter';
import { CameraTrouble, RollFinished } from './messages';
import { useShooter } from './use-shooter';

type Mode = 'photo' | 'video' | 'voice';

/** The guest's phone, held like the back of a disposable camera in the hosts' colour. */
export function CameraScreen({ onPhotos, queueStatus }: { onPhotos: () => void; queueStatus: ReactNode }) {
  const { guest, t } = useGuestContext();
  const { event } = guest;
  const [mode, setMode] = useState<Mode>('photo');
  const [facing, setFacing] = useState<Facing>('environment');
  const [flash, setFlash] = useSetting('flash', false);
  const [sound, setSound] = useSetting('sound', true);
  const [idea, setIdea] = useState(0);
  const recordsVideo = useBrowserFact(() => canRecord('video'), false);
  const recordsAudio = useBrowserFact(() => canRecord('audio'), false);
  const onApple = useBrowserFact(isAppleTouch, false);
  const finder = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const roll = useRef<HTMLInputElement>(null);
  const phoneCamera = useRef<HTMLInputElement>(null);

  const camera = useCamera({ video, active: mode !== 'voice' && guest.left !== 0, facing, forVideo: mode === 'video' });
  const zoom = useZoom(camera);
  const shooter = useShooter({ camera, video, finder, facing, digitalZoom: zoom.digital, flash, sound });
  const clip = useRecorder('video', event.maxVideoSeconds, shooter.keepClip);
  const { left, notice, setNotice } = shooter;
  const finished = left === 0;

  useEffect(() => {
    void openFilmLab();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);

  function pressShutter() {
    if (mode === 'photo') void shooter.takePhoto();
    else if (clip.recording) clip.stop();
    else if (camera.stream && !finished) clip.start(camera.stream);
  }

  const modes: { mode: Mode; label: string; icon: ReactNode }[] = [{ mode: 'photo', label: t.photoMode, icon: <CameraIcon size={18} /> }];
  if (event.kinds.includes('VIDEO') && recordsVideo) modes.push({ mode: 'video', label: t.videoMode, icon: <Video size={18} /> });
  if (event.kinds.includes('AUDIO') && recordsAudio) modes.push({ mode: 'voice', label: t.voiceMode, icon: <Mic size={18} /> });

  const trouble = camera.status === 'live' || camera.status === 'starting' ? null : camera.status;
  const photoLabel =
    event.shotLimit === null ? t.takePicture : `${t.takePicture}. ${t.shotsLeftLabel(left ?? 0, event.shotLimit)}`;
  const shutterLabel = mode === 'photo' ? photoLabel : clip.recording ? t.stopRecording : t.startRecording;

  return (
    <main className="camera-screen">
      <h1 className="sr-only">{event.title}</h1>
      <div className="finder-area">
        {mode === 'voice' ? (
          <VoiceNote />
        ) : guest.left === 0 ? (
          <RollFinished onPhotos={onPhotos} />
        ) : (
          <div ref={finder} className="finder" {...zoom.pinch}>
            <video
              ref={video}
              playsInline
              muted
              autoPlay
              className="h-full w-full object-cover"
              style={{
                transform: `scale(${facing === 'user' ? -zoom.digital : zoom.digital}, ${zoom.digital})`,
                filter: event.filmLook === 'mono' ? 'grayscale(1)' : undefined,
              }}
            />
            <FinderFrame />
            {camera.status === 'starting' && (
              <p className="absolute inset-0 grid place-items-center px-8 text-center text-lg">{t.starting}</p>
            )}
            {trouble && (
              <CameraTrouble problem={trouble} onRetry={camera.restart} onPhoneCamera={() => phoneCamera.current?.click()} />
            )}
            {camera.status === 'live' && (
              <>
                <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
                  {camera.hasTorch || facing === 'user' ? (
                    <FinderToggle label={flash ? t.flashOn : t.flashOff} on={flash} onClick={() => setFlash(!flash)}>
                      {flash ? <Zap fill="currentColor" /> : <ZapOff />}
                    </FinderToggle>
                  ) : (
                    <span className="w-11 flex-none" />
                  )}
                  {clip.recording && (
                    <p role="timer" className="rounded-card bg-red px-3 py-2 font-display tabular-nums">
                      {Math.floor(clip.elapsedMs / 1000)} / {event.maxVideoSeconds}
                    </p>
                  )}
                  <FinderToggle label={sound ? t.soundOn : t.soundOff} on={sound} onClick={() => setSound(!sound)}>
                    {sound ? <Volume2 /> : <VolumeX />}
                  </FinderToggle>
                </div>
                {event.prompts.length > 0 && mode === 'photo' && (
                  <button
                    type="button"
                    onClick={() => setIdea((current) => (current + 1) % event.prompts.length)}
                    className="absolute start-3 end-17 bottom-3 me-auto min-h-11 w-fit rounded-card bg-ink/75 px-3.5 py-2 text-start leading-snug font-semibold text-balance"
                  >
                    <span dir="auto">{event.prompts[idea % event.prompts.length]}</span>
                    <span className="sr-only">. {t.anotherIdea}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => zoom.set(zoom.level >= 2 ? 1 : 2)}
                  aria-label={`${t.zoom} ${zoom.level.toFixed(1)}`}
                  dir="ltr"
                  className="absolute end-3 bottom-3 grid h-11 min-w-11 place-items-center rounded-full bg-ink/75 px-2 font-bold tabular-nums"
                >
                  {zoom.level.toFixed(zoom.level % 1 ? 1 : 0)}×
                </button>
              </>
            )}
            {shooter.presses > 0 && <div key={shooter.presses} className="shutter-blink" aria-hidden="true" />}
          </div>
        )}
        {notice && (
          <p role="alert" className="on-amber absolute inset-x-3 bottom-3 z-10 bg-amber px-4 py-3 font-semibold text-ink">
            {notice}
          </p>
        )}
      </div>

      <div className="camera-body">
        <div className="absolute end-[max(1.5rem,calc(50%-14.5rem))] -top-3">
          <ThumbWheel turns={shooter.presses} />
        </div>
        <div className="mx-auto w-full max-w-lg">
          <div className="flex items-center justify-between gap-4 px-5 pt-3.5">
            <p className="line-clamp-2 min-w-0 font-display text-base leading-tight" dir="auto">
              {event.title}
            </p>
            <ExposureCounter left={left} total={event.shotLimit} taken={guest.used + shooter.inHand} />
          </div>

          {(modes.length > 1 || event.cameraRoll) && (
            <div className="flex gap-1 px-4 pt-2.5">
              {modes.length > 1 &&
                modes.map((option) => (
                  <ModeButton
                    key={option.mode}
                    icon={option.icon}
                    label={option.label}
                    pressed={mode === option.mode}
                    disabled={clip.recording}
                    onClick={() => setMode(option.mode)}
                  />
                ))}
              {event.cameraRoll && (
                <ModeButton
                  icon={<Upload size={18} />}
                  label={modes.length > 1 ? t.add : t.addFiles}
                  description={t.addFiles}
                  disabled={finished || clip.recording}
                  onClick={() => roll.current?.click()}
                />
              )}
            </div>
          )}

          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 pt-3">
            <BodyButton label={t.photos} onClick={onPhotos} className="justify-self-start">
              <ImageIcon />
            </BodyButton>
            {mode === 'voice' ? (
              <span className="h-[5.25rem]" />
            ) : (
              <ShutterButton
                label={shutterLabel}
                recording={clip.recording}
                disabled={shooter.busy || finished || camera.status !== 'live'}
                onPress={pressShutter}
              />
            )}
            <BodyButton
              label={t.switchCamera}
              onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')}
              disabled={mode === 'voice' || clip.recording || finished}
              className="justify-self-end"
            >
              <RefreshCw />
            </BodyButton>
          </div>
          <div className="flex min-h-10 items-center justify-center px-5 pt-1">{queueStatus}</div>
        </div>
      </div>

      {shooter.screenFlash && <div aria-hidden="true" className="fixed inset-0 z-50 bg-white" />}
      <input
        ref={phoneCamera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(change) => {
          void shooter.fromPhoneCamera(change.target.files?.[0]);
          change.target.value = '';
        }}
      />
      <input
        ref={roll}
        type="file"
        multiple
        accept={acceptedFiles(event.kinds.includes('VIDEO'), onApple)}
        hidden
        onChange={(change) => {
          void shooter.fromRoll([...(change.target.files ?? [])]);
          change.target.value = '';
        }}
      />
    </main>
  );
}

/**
 * iPhones hand over HEIC files unless the page names the formats it wants, and
 * most browsers cannot show HEIC. Naming JPEG makes the phone convert for us.
 */
function acceptedFiles(video: boolean, onApple: boolean): string {
  if (onApple) return `image/jpeg,image/png,image/webp${video ? ',video/mp4,video/quicktime' : ''}`;
  return video ? 'image/*,video/*' : 'image/*';
}
