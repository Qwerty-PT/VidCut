import React from 'react';
import { AbsoluteFill, Audio, Freeze, Img, OffthreadVideo, Sequence, continueRender, delayRender, useCurrentFrame, useVideoConfig } from 'remotion';

/** Vídeo com transparência (componente estável: não pode ser criado dentro do render) */
const AlphaVideo: React.FC<React.ComponentProps<typeof OffthreadVideo>> = (pr) => <OffthreadVideo {...pr} transparent />;
import type { Clip, ClipColor, CompositionProps, LottieAsset, MediaItem, Track } from './types';
import { clipSpeed, mediaUrl, sourceFrames } from './types';
import { fadeFactor } from './motion';
import { Lottie, type LottieAnimationData } from '@remotion/lottie';
import { lottieMedia } from './lottie';
import { THEME_KEY, getTheme } from './themes';
import { activeTransitions, transitionStyle, transitionVolume, type ActiveTransitions } from './transitions';
import { animState, blockStyle } from './anim';
import { TextLayer } from './TextLayer';
import { baseSize, mediaStyle } from './transform';
import { animatedTransform } from './keyframes';
import { getTemplate } from './templates';
import { TemplateDurationContext } from './template-api';
import { fontFaceCss, userFontFamily, type FontAsset } from './userfonts';
import { combineEffects } from './effects';
import { volumeAt } from './volume';
import { StickerArt, stickerMedia } from './stickers';
import { rampSegments } from './speedramp';
import { maskStyle } from './mask';
import { PlaceholderBox } from './placeholder';

/** Fontes próprias do projeto: injeta o @font-face e espera que carreguem antes de desenhar */
const ProjectFonts: React.FC<{ fonts?: Record<string, FontAsset> }> = ({ fonts }) => {
  const css = React.useMemo(() => fontFaceCss(fonts), [fonts]);
  const ids = React.useMemo(() => Object.keys(fonts ?? {}).sort().join(','), [fonts]);
  React.useLayoutEffect(() => {
    if (!ids || typeof document === 'undefined' || !document.fonts) return;
    const handle = delayRender('Fontes do projeto');
    const loads = ids.split(',').map((id) => document.fonts.load(`40px "${userFontFamily(id)}"`).catch(() => undefined));
    Promise.all(loads).finally(() => continueRender(handle));
  }, [ids, css]);
  return css ? <style>{css}</style> : null;
};


const clampFrame = (f: number, duration: number) => Math.min(duration - 1, Math.max(0, f));

/** Opacidade, transformações e volume de um clip de vídeo num frame global */
function clipLook(clip: Clip, act: ActiveTransitions, g: number, H = 1080) {
  let opacity = fadeFactor(clampFrame(g - clip.start, clip.duration), clip.duration, clip.fadeIn, clip.fadeOut);
  let volume = opacity;
  const transforms: string[] = [];
  const filters: string[] = [];
  let clipPath: string | undefined;
  let flash = 0, rgb = 0;
  const apply = (role: 'in' | 'out', tr: NonNullable<ActiveTransitions['inT']>, t: number) => {
    const r = transitionStyle(tr.type, role, t, { frame: g, H, dir: tr.dir, seed: tr.seed });
    opacity *= r.opacity;
    volume *= transitionVolume(role, t);
    if (r.style.transform) transforms.push(String(r.style.transform));
    if (r.style.clipPath) clipPath = String(r.style.clipPath);
    if (r.style.filter) filters.push(String(r.style.filter));
    if (r.flash) flash = Math.max(flash, r.flash);
    if (r.rgb) rgb = Math.max(rgb, r.rgb);
  };
  if (act.inT) {
    const w0 = clip.start - act.inT.pre;
    const len = act.inT.pre + act.inT.post;
    if (g < w0 + len) apply('in', act.inT, (g - w0) / len);
  }
  // animação de entrada/saída (mesmos presets do texto, aplicados ao clip inteiro)
  const st = animState(clip.animIn, clip.animOut, g - clip.start, clip.duration);
  if (st.phase !== 'idle' && st.anim && g >= clip.start && g < clip.start + clip.duration) {
    const r = blockStyle(st.anim.preset, st.p, 120);
    opacity *= r.opacity;
    if (r.style.transform) transforms.push(String(r.style.transform));
    if (r.style.clipPath) clipPath = String(r.style.clipPath);
  }
  if (act.outT) {
    const end = clip.start + clip.duration;
    const w0 = end - act.outT.pre;
    const len = act.outT.pre + act.outT.post;
    if (g >= w0) apply('out', act.outT, (g - w0) / len);
  }
  return {
    opacity, volume, flash, rgb,
    style: { transform: transforms.join(' ') || undefined, clipPath, filter: filters.join(' ') || undefined } as React.CSSProperties,
  };
}

/** Camada de um clip visual: opacidade/transformações da transição, separação RGB (glitch) e clarão (flash) */
const Layer: React.FC<{ look: ReturnType<typeof clipLook>; id: string; children: React.ReactNode }> = ({ look, id, children }) => {
  const fid = `vc-rgb-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const rgb = look.rgb > 0.2 ? look.rgb : 0;
  const filter = [rgb ? `url(#${fid})` : '', look.style.filter ?? ''].join(' ').trim() || undefined;
  return (
    <AbsoluteFill style={{ opacity: look.opacity, ...look.style, filter }}>
      {rgb > 0 && (
        <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden>
          <filter id={fid} x="-5%" y="0%" width="110%" height="100%" colorInterpolationFilters="sRGB">
            <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
            <feOffset in="r" dx={rgb} dy={0} result="ro" />
            <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" result="gb" />
            <feOffset in="gb" dx={-rgb} dy={0} result="gbo" />
            <feBlend in="ro" in2="gbo" mode="screen" />
          </filter>
        </svg>
      )}
      {children}
      {look.flash > 0 && <AbsoluteFill style={{ background: '#ffffff', opacity: look.flash }} />}
    </AbsoluteFill>
  );
};

/** Filtro CSS para os ajustes de cor (brilho, contraste, saturação, sépia, desfocar) */
function colorFilter(c: ClipColor | undefined, H: number): string | undefined {
  if (!c) return undefined;
  const parts: string[] = [];
  if (c.brightness) parts.push(`brightness(${1 + c.brightness / 100})`);
  if (c.contrast) parts.push(`contrast(${1 + c.contrast / 100})`);
  if (c.saturation) parts.push(`saturate(${Math.max(0, 1 + c.saturation / 100)})`);
  if (c.sepia) parts.push(`sepia(${c.sepia / 100})`);
  if (c.blur) parts.push(`blur(${(c.blur * H) / 1080}px)`);
  return parts.length ? parts.join(' ') : undefined;
}

/** Camadas por cima da imagem: temperatura (tom quente/frio) e vinheta */
const ColorOverlays: React.FC<{ color?: ClipColor }> = ({ color }) => {
  if (!color) return null;
  const t = color.temperature;
  return (
    <>
      {t !== 0 && (
        <div style={{
          position: 'absolute', inset: 0, mixBlendMode: 'soft-light',
          background: t > 0 ? `rgba(255, 138, 20, ${(t / 100) * 0.75})` : `rgba(20, 120, 255, ${(-t / 100) * 0.75})`,
        }} />
      )}
      {color.vignette > 0 && (
        <div style={{
          position: 'absolute', inset: 0,
          background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${(color.vignette / 100) * 0.85}) 100%)`,
        }} />
      )}
    </>
  );
};

const VisualClip: React.FC<{
  clip: Clip; media?: MediaItem; track: Track; base: string; fps: number; act: ActiveTransitions; from: number; pre: number; post: number;
  resolveMedia: (id: string) => string; lottie?: LottieAsset;
}> = ({ clip, media, track, base, fps, act, from, pre, post, resolveMedia, lottie }) => {
  const local = useCurrentFrame();
  const { width: W, height: H } = useVideoConfig();
  const look = clipLook(clip, act, from + local, H);
  const src = media ? mediaUrl(base, media.path) : '';
  const tf = animatedTransform(clip, clampFrame(from + local - clip.start, clip.duration));
  look.opacity *= tf.opacity;
  const silent = track.muted || clip.audioDetached || (!clip.volKeys?.length && clip.volume === 0);
  const sp = clipSpeed(clip);
  const fill: React.CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'fill' };
  // caixa posicionada/transformada com filtros de cor; a media enche a caixa
  const box = clip.template || (clip.placeholder && !media) ? { w: W, h: H } : baseSize(clip.lottie ? lottieMedia(lottie) : clip.sticker ? stickerMedia(clip.sticker) : media, W, H, tf.fit);
  const fx = combineEffects(clip.effects, { clipId: clip.id, t: clampFrame(from + local - clip.start, clip.duration), fps, dur: clip.duration, w: box.w, h: box.h, k: H / 1080 });
  const frameBox = (children: React.ReactNode) => {
    const ms = mediaStyle(tf, box);
    const filter = [colorFilter(clip.color, H), fx?.filter].filter(Boolean).join(' ') || undefined;
    return (
      <div style={{ ...ms, transform: fx?.transform ? `${ms.transform} ${fx.transform}` : ms.transform, filter, ...(maskStyle(clip.mask, box.w, box.h) as React.CSSProperties) }}>
        {fx?.svg}
        {children}
        <ColorOverlays color={clip.color} />
        {fx?.overlay}
      </div>
    );
  };

  if (clip.template) {
    const def = getTemplate(clip.template.id);
    if (!def) return null;
    const props: Record<string, unknown> = { ...clip.template.props };
    for (const f of def.fields) if (f.type === 'image') props[f.key] = props[f.key] ? resolveMedia(String(props[f.key])) : '';
    for (const f of def.fields) if (props[f.key] === undefined) props[f.key] = f.default;
    const Comp = def.component;
    const th = getTheme(props[THEME_KEY]);
    const glowColor = String(props.destaque ?? th?.colors.accent ?? '#ffffff');
    // brilho néon nas letras (com fundo opaco um filtro no quadro inteiro só brilharia nas margens)
    const glowCls = th?.glow ? `vc-glow-${clip.id.replace(/[^a-zA-Z0-9_-]/g, '')}` : '';
    const glowCss = th?.glow ? `.${glowCls} *{text-shadow:0 0 ${4 * (H / 1080)}px ${glowColor},0 0 ${14 * (H / 1080)}px ${glowColor},0 0 ${34 * (H / 1080)}px ${glowColor}88}` : '';
    return (
      <Layer look={look} id={clip.id}>
        {frameBox(
          <Sequence from={pre} durationInFrames={clip.duration + post} layout="none">
            <TemplateDurationContext.Provider value={clip.duration}>
              {glowCls ? <AbsoluteFill className={glowCls}><style>{glowCss}</style><Comp p={props} /></AbsoluteFill> : <Comp p={props} />}
            </TemplateDurationContext.Provider>
          </Sequence>,
        )}
      </Layer>
    );
  }

  if (clip.placeholder && !media) {
    return <Layer look={look} id={clip.id}>{frameBox(<PlaceholderBox label={clip.placeholder.label} accept={clip.placeholder.accept} w={box.w} h={box.h} />)}</Layer>;
  }

  if (clip.sticker) {
    return (
      <Layer look={look} id={clip.id}>
        {frameBox(<StickerArt sticker={clip.sticker} rel={clampFrame(from + local - clip.start, clip.duration)} fps={fps} />)}
      </Layer>
    );
  }

  if (clip.lottie) {
    if (!lottie) return null;
    return (
      <Layer look={look} id={clip.id}>
        {frameBox(
          <Sequence from={pre} durationInFrames={clip.duration + post} layout="none">
            <Lottie animationData={lottie.data as unknown as LottieAnimationData} loop={clip.lottie.loop} playbackRate={sp} style={fill} />
          </Sequence>,
        )}
      </Layer>
    );
  }

  if (!media) return null;
  // fundo desfocado: o mesmo vídeo/imagem a encher o quadro, ampliado e desfocado, por baixo do clip
  const blurPx = clip.bgBlur ? (8 + clip.bgBlur * 0.72) * (H / 1080) : 0;
  const bgStyle: React.CSSProperties = {
    position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover',
    transform: 'scale(1.12)', filter: [`blur(${blurPx}px)`, 'brightness(0.82)', colorFilter(clip.color, H) ?? ''].join(' ').trim(),
  };
  if (media.kind === 'image') {
    return (
      <Layer look={look} id={clip.id}>
        {blurPx > 0 && <AbsoluteFill style={{ overflow: 'hidden' }}><Img src={src} style={bgStyle} /></AbsoluteFill>}
        {frameBox(<Img src={src} style={fill} />)}
      </Layer>
    );
  }

  // vídeo com transparência (fundo removido): no export, o Remotion tem de extrair fotogramas com alfa
  const Vid = media.alpha ? AlphaVideo : OffthreadVideo;
  if (clip.speedRamp) {
    // curva de velocidade: troços de velocidade constante, cada um com o seu leitor (pré-carregado)
    const segs = rampSegments(clip.speedRamp, clip.duration);
    const lastSrc = Math.max(0, Math.floor(clip.trimStart + clip.speedRamp.src) - 1);
    const pieces = (style: React.CSSProperties, withSound: boolean) => (<>
      {pre > 0 && (
        <Sequence from={0} durationInFrames={pre} layout="none">
          <Freeze frame={0}><Vid src={src} trimBefore={clip.trimStart > 0 ? clip.trimStart : undefined} muted style={style} /></Freeze>
        </Sequence>
      )}
      {segs.map((g) => {
        const tb = Math.round(clip.trimStart + g.srcStart);
        return (
          <Sequence key={g.from} from={pre + g.from} durationInFrames={g.dur} premountFor={Math.round(fps * 0.5)}>
            <Vid
              src={src} trimBefore={tb > 0 ? tb : undefined} playbackRate={g.rate} style={style}
              muted={!withSound || silent || g.rate < 0.25 || g.rate > 4}
              volume={withSound ? (f) => (silent ? 0 : volumeAt(clip, g.from + f) * clipLook(clip, act, from + pre + g.from + f, H).volume) : undefined}
            />
          </Sequence>
        );
      })}
      {post > 0 && (
        <Sequence from={pre + clip.duration} durationInFrames={post} layout="none">
          <Freeze frame={0}><Vid src={src} trimBefore={lastSrc > 0 ? lastSrc : undefined} muted style={style} /></Freeze>
        </Sequence>
      )}
    </>);
    return (
      <Layer look={look} id={clip.id}>
        {blurPx > 0 && <AbsoluteFill style={{ overflow: 'hidden' }}>{pieces(bgStyle, false)}</AbsoluteFill>}
        {frameBox(pieces(fill, true))}
      </Layer>
    );
  }

  // Frames extra da fonte antes/depois do clip (para a transição); se não houver, congela.
  // trimStart está em frames da fonte; na timeline cada frame consome `sp` frames da fonte.
  const srcLen = sourceFrames(media, fps);
  const preReal = clip.trimStart >= pre * sp;
  const postReal = clip.trimStart + (clip.duration + post) * sp <= srcLen;
  const mainFrom = preReal ? 0 : pre;
  const mainDur = clip.duration + (preReal ? pre : 0) + (postReal ? post : 0);
  const mainTrim = Math.round(clip.trimStart - (preReal ? pre * sp : 0));
  const lastSrc = Math.max(0, Math.floor(clip.trimStart + clip.duration * sp) - 1);

  return (
    <Layer look={look} id={clip.id}>
      {blurPx > 0 && (
        <AbsoluteFill style={{ overflow: 'hidden' }}>
          <Sequence from={mainFrom} durationInFrames={mainDur} layout="none">
            <Vid src={src} trimBefore={mainTrim > 0 ? mainTrim : undefined} muted playbackRate={sp} style={bgStyle} />
          </Sequence>
        </AbsoluteFill>
      )}
      {frameBox(<>
      {pre > 0 && !preReal && (
        <Sequence from={0} durationInFrames={pre} layout="none">
          <Freeze frame={0}>
            <Vid src={src} trimBefore={clip.trimStart > 0 ? clip.trimStart : undefined} muted style={fill} />
          </Freeze>
        </Sequence>
      )}
      <Sequence from={mainFrom} durationInFrames={mainDur} layout="none">
        <Vid
          src={src}
          trimBefore={mainTrim > 0 ? mainTrim : undefined}
          muted={silent}
          playbackRate={sp}
          volume={(f) => (silent ? 0 : volumeAt(clip, mainFrom + f - pre) * clipLook(clip, act, from + mainFrom + f, H).volume)}
          style={fill}
        />
      </Sequence>
      {post > 0 && !postReal && (
        <Sequence from={pre + clip.duration} durationInFrames={post} layout="none">
          <Freeze frame={0}>
            <Vid src={src} trimBefore={lastSrc > 0 ? lastSrc : undefined} muted style={fill} />
          </Freeze>
        </Sequence>
      )}
      </>)}
    </Layer>
  );
};

const AudioClip: React.FC<{ clip: Clip; media: MediaItem; track: Track; base: string }> = ({ clip, media, track, base }) => {
  if (track.muted) return null;
  if (clip.speedRamp) {
    return (
      <>
        {rampSegments(clip.speedRamp, clip.duration).map((g) => {
          const tb = Math.round(clip.trimStart + g.srcStart);
          if (g.rate < 0.25 || g.rate > 4) return null; // muito lento/rápido: sem som (como no CapCut)
          return (
            <Sequence key={g.from} from={g.from} durationInFrames={g.dur} layout="none">
              <Audio src={mediaUrl(base, media.path)} trimBefore={tb > 0 ? tb : undefined} playbackRate={g.rate}
                volume={(f) => volumeAt(clip, g.from + f) * fadeFactor(g.from + f, clip.duration, clip.fadeIn, clip.fadeOut)} />
            </Sequence>
          );
        })}
      </>
    );
  }
  return (
    <Audio
      src={mediaUrl(base, media.path)}
      trimBefore={clip.trimStart > 0 ? clip.trimStart : undefined}
      playbackRate={clipSpeed(clip)}
      volume={(f) => volumeAt(clip, f) * fadeFactor(f, clip.duration, clip.fadeIn, clip.fadeOut)}
    />
  );
};

export const VidCutComposition: React.FC<CompositionProps> = ({ project, mediaBase }) => {
  const mediaById = new Map(project.media.map((m) => [m.id, m]));
  const resolveMedia = (id: string) => { const m = mediaById.get(id); return m ? mediaUrl(mediaBase, m.path) : ''; };
  // Pista 0 fica por cima → desenhar de baixo para cima
  const ordered = [...project.tracks].reverse();

  return (
    <AbsoluteFill style={{ backgroundColor: project.background }}>
      <ProjectFonts fonts={project.fonts} />
      {ordered.map((track) =>
        [...track.clips].sort((a, b) => a.start - b.start).map((clip) => {
          const media = mediaById.get(clip.mediaId);
          if (clip.duration <= 0) return null;
          if (!media && !((clip.text || clip.template || clip.lottie || clip.sticker || clip.placeholder) && track.kind !== 'audio')) return null;
          if (track.kind === 'audio' && media) {
            return (
              <Sequence key={clip.id} from={clip.start} durationInFrames={clip.duration} name={media.name}>
                <AudioClip clip={clip} media={media} track={track} base={mediaBase} />
              </Sequence>
            );
          }
          if (track.hidden) return null;
          if (clip.text || (!media && !clip.template && !clip.lottie && !clip.sticker && !clip.placeholder)) {
            return (
              <Sequence key={clip.id} from={clip.start} durationInFrames={clip.duration} name="Texto">
                {clip.text && <TextLayer clip={clip} text={clip.text} />}
              </Sequence>
            );
          }
          const act = activeTransitions(track, clip);
          const pre = act.inT?.pre ?? 0;
          const post = act.outT?.post ?? 0;
          const from = clip.start - pre;
          return (
            <Sequence key={clip.id} from={from} durationInFrames={clip.duration + pre + post} name={media?.name ?? clip.template?.id ?? clip.sticker?.name ?? 'Lottie'}>
              <VisualClip clip={clip} media={media} track={track} base={mediaBase} fps={project.fps} act={act} from={from} pre={pre} post={post} resolveMedia={resolveMedia} lottie={clip.lottie ? project.lotties?.[clip.lottie.assetId] : undefined} />
            </Sequence>
          );
        }),
      )}
    </AbsoluteFill>
  );
};
