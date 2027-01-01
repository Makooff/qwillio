import React from 'react';
import { Composition, useCurrentFrame, useVideoConfig } from 'remotion';
import { useOutfit } from '../lib';
import { useFonts } from '../pub2/Pub2';
import type { Film } from './base';
import { Colle, COLLE_S } from './Colle';
import { Departs, DEPARTS_S } from './Departs';
import { Bip, BIP_S } from './Bip';
import { Capot, CAPOT_S } from './Capot';
import { Etoiles, ETOILES_S } from './Etoiles';
import { Feu, FEU_S } from './Feu';
import { Heure, HEURE_S } from './Heure';
import { Nuit, NUIT_S } from './Nuit';
import { Notice, NOTICE_S } from './Notice';
import { Notes, NOTES_S } from './Notes';
import { Septante, SEPTANTE_S } from './Septante';
import { Chantier, CHANTIER_S } from './Chantier';
import { Lignes, LIGNES_S } from './Lignes';
import { Qui, QUI_S } from './Qui';
import { Ticket, TICKET_S } from './Ticket';
import { Urgent, URGENT_S } from './Urgent';
import { Chasse, CHASSE_S } from './Chasse';
import { Valentin, VALENTIN_S } from './Valentin';

const FILMS: Record<string, [React.FC<Film>, number]> = { heure: [Heure, HEURE_S], departs: [Departs, DEPARTS_S], valentin: [Valentin, VALENTIN_S], septante: [Septante, SEPTANTE_S], capot: [Capot, CAPOT_S], notes: [Notes, NOTES_S], ticket: [Ticket, TICKET_S], chantier: [Chantier, CHANTIER_S], qui: [Qui, QUI_S], lignes: [Lignes, LIGNES_S], notice: [Notice, NOTICE_S], etoiles: [Etoiles, ETOILES_S], feu: [Feu, FEU_S], urgent: [Urgent, URGENT_S], colle: [Colle, COLLE_S], chasse: [Chasse, CHASSE_S], bip: [Bip, BIP_S], nuit: [Nuit, NUIT_S] };
const SIZES = { '9x16': [1080, 1920], '4x5': [1080, 1350] } as const;
function Play({ film }: { film: string }) {
  useOutfit(); useFonts();
  const { fps, width, height } = useVideoConfig(), F = FILMS[film][0];
  return <F t={useCurrentFrame() / fps} w={width} h={height} />;
}
/** Une composition par film et par format : `Etsi-<film>-<format>`. */
export const EtsiCompositions = () => <>{Object.entries(FILMS).flatMap(([film, [, s]]) => Object.entries(SIZES).map(([f, [w, h]]) => <Composition key={film + f} id={`Etsi-${film}-${f}`} component={Play} defaultProps={{ film }} durationInFrames={Math.round(s * 60)} fps={60} width={w} height={h} />))}</>;
