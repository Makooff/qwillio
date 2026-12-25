import type { ReactNode } from 'react';
import { Check, Headphones, Mic2 } from '../icons';
import { Container, Section, H2 } from './Primitives';
import RevealV2 from './RevealV2';
import TryVoiceButton from './TryVoiceButton';
import './marketing-sections.css';
import type { Lang } from '../../i18n';
import { pick } from '../../lib/locale';

type Props = { lang: Lang };
type Scene = 'business' | 'setup';

/** Original illustrative fragments, not screenshots or real customer activity. */
function ImageStage({ scene, label, children }: { scene: Scene; label: string; children: ReactNode }) {
  const photo = scene === 'setup' ? 'scene-business-blur.webp' : 'unique-business-blur.webp';
  return <div className={`qms-media qms-media--${scene}`} role="img" aria-label={label}>
    <img className="qms-media-bg" src={`/marketing/${photo}`} alt="" loading="lazy" decoding="async" width={1100} height={800} />
    <div className="qms-media-art" aria-hidden="true">{children}</div>
  </div>;
}
function Paper({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`qms-paper ${className}`}>{children}</div>;
}
function Visual({ scene, lang }: { scene: Scene; lang: Lang }) {
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  if (scene === 'business') return <ImageStage scene={scene} label={tr('Illustration : les informations de votre établissement', 'Illustration: your business information', 'Illustratie: de gegevens van uw zaak')}>
    <Paper><span className="qms-label">{tr('Votre établissement', 'Your business', 'Uw zaak')}</span><div className="qms-form-row"><small>{tr('Nom et adresse', 'Name and address', 'Naam en adres')}</small><span>{tr('Vos informations', 'Your details', 'Uw gegevens')}</span></div><div className="qms-form-row"><small>{tr('Horaires et services', 'Hours and services', 'Openingsuren en diensten')}</small><span>{tr('Vos règles d’accueil', 'Your reception rules', 'Uw afspraken voor het onthaal')}</span></div></Paper>
  </ImageStage>;
  return <ImageStage scene={scene} label={tr('Illustration : voix et consignes de votre assistant', 'Illustration: voice and instructions for your assistant', 'Illustratie: stem en instructies van uw assistent')}>
    <Paper><span className="qms-label"><Mic2 size={19} />{tr('Votre assistant', 'Your assistant', 'Uw assistent')}</span><strong className="qms-scene-title">{tr('À votre façon.', 'Your way.', 'Op uw manier.')}</strong><div className="qms-note-rows">{(tr(
['La voix qui vous correspond', 'Vos réponses habituelles', 'Vos consignes de transfert'],
['The right voice for you', 'Your usual answers', 'Your handoff instructions'],
['De stem die bij u past', 'Uw gebruikelijke antwoorden', 'Uw instructies voor doorverbinden'],
)).map(s => <span key={s}><Check size={15} />{s}</span>)}</div></Paper>
  </ImageStage>;
}

export function LaunchSteps({ lang }: Props) {
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const steps = tr(
[
    ['Présentez votre établissement', 'Donnez l’adresse de votre site, photographiez vos tarifs ou dites-le simplement dans le chat. Vous relisez, elle retient.'],
    ['Donnez-lui votre façon d’accueillir', 'Choisissez une voix et précisez vos réponses, votre agenda et les situations à transférer à votre équipe.'],
    ['Essayez avant de lui confier la ligne', 'Passez un appel test, vérifiez ses réponses et ajustez vos consignes. Vous décidez quand activer le renvoi.'],
  ],
[
    ['Introduce your business', 'Give your website address, photograph your prices or just say it in the chat. You review, she remembers.'],
    ['Make the welcome your own', 'Choose a voice and set the answers, calendar and situations that need your team.'],
    ['Try it before handing over the line', 'Make a test call, check the answers and adjust your instructions. You decide when to forward calls.'],
  ],
[
    ['Stel uw zaak voor', 'Geef het adres van uw website, fotografeer uw tarieven of zeg het gewoon in de chat. U leest na, zij onthoudt.'],
    ['Geef haar uw manier van onthalen', 'Kies een stem en leg uw antwoorden vast, uw agenda en de situaties die naar uw team moeten.'],
    ['Probeer het voor u de lijn toevertrouwt', 'Doe een testoproep, controleer haar antwoorden en pas uw instructies aan. U beslist wanneer u het doorschakelen activeert.'],
  ],
);
  return <Section variant="band" aria-labelledby="launch-heading" className="qms qms-launch" hairline>
    <Container><div className="qms-section-intro"><H2 id="launch-heading">{tr('De vos consignes au premier appel', 'From your instructions to the first call', 'Van uw instructies tot de eerste oproep')}</H2><p>{tr('Trois étapes concrètes. Et la possibilité d’essayer avant de changer vos habitudes.', 'Three practical steps. And a chance to try before changing your routine.', 'Drie concrete stappen. En de kans om het uit te proberen voor u iets verandert aan uw gewoontes.')}</p></div>
      <ol className="qms-launch-grid">{steps.map(([title, body], i) => <li key={title} data-launch-step><RevealV2 index={i}>
        {i < 2 ? <Visual scene={i === 0 ? 'business' : 'setup'} lang={lang} /> : <div className="qms-media qms-media--test" role="group" aria-label={tr('Essayer la démo vocale', 'Try the voice demo', 'De spraakdemo proberen')}>
          <img className="qms-media-bg" src="/marketing/unique-test-blur.webp" alt="" loading="lazy" decoding="async" width={1100} height={800} />
          <div className="qms-media-art"><Paper className="qms-call-preview"><div className="qms-call-header"><span className="qms-call-avatar"><Headphones size={23} aria-hidden="true" /></span><div><span className="qms-label">Qwillio</span><strong>{tr('Parlez-lui pour de vrai', 'Have a real conversation', 'Spreek echt met haar')}</strong></div></div><div className="qms-call-wave" aria-hidden="true">{[8, 15, 24, 13, 30, 20, 34, 16, 26, 12, 21, 8].map((height, j) => <i key={j} style={{ height }} />)}</div><TryVoiceButton variant="primary">{tr('Tester un appel', 'Try a call', 'Een oproep testen')}</TryVoiceButton><small>{tr('Démo dans votre navigateur · Micro requis', 'Browser demo · Microphone required', 'Demo in uw browser · Microfoon vereist')}</small></Paper></div>
        </div>}
        <div className="qms-step-heading"><span>{i + 1}</span><h3>{title}</h3></div><p>{body}</p>
      </RevealV2></li>)}</ol>
    </Container>
  </Section>;
}
