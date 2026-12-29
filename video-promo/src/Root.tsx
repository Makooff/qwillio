import React from 'react';
import { Composition } from 'remotion';
import { SignalFilm, SIGNAL_DURATION, SIGNAL_FPS, SIGNAL_SIZE, type SignalFormat, type SignalKind } from './signal/SignalFilm';
import { EtsiCompositions } from './etsi';
import { Film } from './Film';
import { Probe } from './Probe';
import { Pub } from './pub/Pub';
import * as PubT from './pub/timeline';
import { Pub2, DURATION as PUB2_DURATION } from './pub2/Pub2';
import { Pub3, DURATION as PUB3_DURATION } from './pub3/Pub3';
import { Pub4, DURATION as PUB4_DURATION } from './pub4/Pub4';
import { AD } from './pub4/fluid';
import { DURATION, FPS } from './timeline';
import { Post, POSTS, POST_FORMATS, type PostFormat } from './shorts/poster';
import { FORMATS, Format, SHORT_FPS, SHORT_IDS, Short, buildTimeline, shortName } from './shorts/Short';
import { SiteLoop, SITE_LOOP_SIZE, siteLoopFrames } from './shorts/siteLoop';
import { SiteExperience, SITE_EXP_SIZE, experienceFrames } from './shorts/siteExperience';

export const RemotionRoot: React.FC = () => (
  <>
  <Composition id="Probe" component={Probe} durationInFrames={1} fps={30} width={1080} height={3000} />
  <Composition id="QwillioFilm" component={Film} durationInFrames={Math.round(DURATION * FPS)} fps={FPS} width={1920} height={1080} />
  <Composition id="QwillioPub" component={Pub} durationInFrames={Math.round(PubT.DURATION * PubT.FPS)} fps={PubT.FPS} width={1080} height={1920} />
  <Composition id="QwillioPub2" component={Pub2} durationInFrames={Math.round(PUB2_DURATION * 60)} fps={60} width={1080} height={1920} />
  <Composition id="QwillioPub3" component={Pub3} durationInFrames={Math.round(PUB3_DURATION * 60)} fps={60} width={1080} height={1920} />
  <Composition id="QwillioPub4" component={Pub4} durationInFrames={Math.round(PUB4_DURATION * 60)} fps={60} width={1080} height={1920} />
  {(['produit', 'affiliation'] as SignalKind[]).flatMap((kind) => (['9x16', '4x5', '16x9'] as SignalFormat[]).map((format) => (
    <Composition key={`signal-${kind}-${format}`} id={`Signal-${kind}-${format}`} component={SignalFilm} defaultProps={{ kind, format }} durationInFrames={Math.round(SIGNAL_DURATION[kind] * SIGNAL_FPS)} fps={SIGNAL_FPS} width={SIGNAL_SIZE[format].w} height={SIGNAL_SIZE[format].h} />
  )))}
  {/* La campagne « Et si ça sonne ? », janvier à mars 2027 (src/etsi). */}
  <EtsiCompositions />
  {/* La série courte : une composition par vidéo (src/shorts). */}
  {SHORT_IDS.flatMap((id) => (Object.keys(FORMATS) as Format[]).map((format) => (
    <Composition key={`${id}-${format}`} id={shortName(id, format)} component={Short} defaultProps={{ id, format, cine: true }} durationInFrames={Math.round(buildTimeline(id).duration * SHORT_FPS)} fps={SHORT_FPS} width={FORMATS[format].w} height={FORMATS[format].h} />
  )))}
  {/* Le rendu fluide, 60 i/s (src/shorts/fluid.tsx) : l'image de la campagne telle que publiée. */}
  {SHORT_IDS.filter((id) => /-c\d+$/.test(id)).flatMap((id) => (Object.keys(FORMATS) as Format[]).map((format) => (
    <Composition key={`${id}-${format}-fluid`} id={`Fluid-${id}-${format}`} component={Short} defaultProps={{ id, format, fluid: true }} durationInFrames={Math.round(buildTimeline(id).duration * 60)} fps={60} width={FORMATS[format].w} height={FORMATS[format].h} />
  )))}
  <Composition id="Fluid-pub4-9x16" component={Short} defaultProps={{ id: 'fr-pub4', format: '9x16', fluid: true, timeline: AD }} durationInFrames={Math.round(PUB4_DURATION * 60)} fps={60} width={1080} height={1920} />
  {/* L'illustration animée du site (fond transparent), FR et EN. */}
  {(['fr-c01', 'en-c01'] as const).map((id) => (
    <Composition key={`site-${id}`} id={`SiteLoop-${id}`} component={SiteLoop} defaultProps={{ id }} durationInFrames={siteLoopFrames(id)} fps={SHORT_FPS} width={SITE_LOOP_SIZE.w} height={SITE_LOOP_SIZE.h} />
  ))}
  {(['fr-c01', 'en-c01'] as const).map((id) => (
    <Composition key={`siteexp-${id}`} id={`SiteExperience-${id}`} component={SiteExperience} defaultProps={{ id }} durationInFrames={experienceFrames(id)} fps={SHORT_FPS} width={SITE_EXP_SIZE.w} height={SITE_EXP_SIZE.h} />
  ))}
  {/* Les posts fixes, Instagram et LinkedIn (4:5). */}
  {(['fr', 'en', 'nl'] as const).flatMap((lang) => POSTS[lang].flatMap((_, i) => (Object.keys(POST_FORMATS) as PostFormat[]).map((fmt) => (
    <Composition key={`post-${lang}-${i}-${fmt}`} id={`Post-${lang}-${String(i + 1).padStart(2, '0')}${fmt === '4x5' ? '' : `-${fmt}`}`} component={Post} defaultProps={{ lang, index: i, fmt }} durationInFrames={1} fps={30} width={POST_FORMATS[fmt].w} height={POST_FORMATS[fmt].h} />
  ))))}  {/* Le style « affiche » (src/shorts/poster.tsx), d'après la référence ElevenLabs. */}
  {SHORT_IDS.flatMap((id) => (Object.keys(FORMATS) as Format[]).map((format) => (
    <Composition key={`${id}-${format}-poster`} id={`${shortName(id, format)}-poster`} component={Short} defaultProps={{ id, format, poster: true }} durationInFrames={Math.round(buildTimeline(id).duration * SHORT_FPS)} fps={SHORT_FPS} width={FORMATS[format].w} height={FORMATS[format].h} />
  )))}
  </>
);
