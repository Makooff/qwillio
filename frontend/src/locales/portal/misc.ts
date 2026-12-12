import type { PortalDict } from './index';

/** Petites briques du portail: questions sans réponse, modules à venir. */
export const misc = {
  'gap.saveFailed': { fr: "La réponse n'a pas pu être enregistrée.", nl: 'Het antwoord kon niet worden opgeslagen.', en: 'The answer could not be saved.' },
  'gap.title': { fr: "Ce que l'IA n'a pas su répondre", nl: 'Wat de AI niet kon beantwoorden', en: 'What the AI could not answer' },
  'gap.count1': { fr: '1 question', nl: '1 vraag', en: '1 question' },
  'gap.countN': { fr: '{n} questions', nl: '{n} vragen', en: '{n} questions' },
  'gap.intro': { fr: "De vrais appelants ont posé ces questions, et l'IA n'avait pas la réponse. Répondez une fois : elle la donnera dès le prochain appel.", nl: 'Echte bellers stelden deze vragen en de AI had het antwoord niet. Antwoord één keer: vanaf de volgende oproep geeft ze het.', en: 'Real callers asked these questions and the AI did not have the answer. Answer once: she will give it from the next call.' },
  'gap.answerPh': { fr: "Votre réponse, telle que l'IA doit la dire", nl: 'Uw antwoord, zoals de AI het moet zeggen', en: 'Your answer, as the AI should say it' },
  'gap.saving': { fr: 'Enregistrement', nl: 'Opslaan', en: 'Saving' },
  'gap.learn': { fr: 'Apprendre', nl: 'Aanleren', en: 'Teach' },
  'gap.dismiss': { fr: 'Sans objet', nl: 'Niet van toepassing', en: 'Not relevant' },
  'soon.title': { fr: '{module} : bientôt disponible', nl: '{module}: binnenkort beschikbaar', en: '{module}: coming soon' },
  'soon.body': { fr: 'Ce module de la suite agent arrive prochainement. Votre réceptionniste IA, elle, est déjà active et répond à vos appels 24 h/24.', nl: 'Deze module van de agentsuite komt binnenkort. Uw AI-receptionist is al actief en beantwoordt uw oproepen 24/7.', en: 'This module of the agent suite is coming soon. Your AI receptionist is already active and answers your calls 24/7.' },
  'soon.back': { fr: 'Retour à la suite agent', nl: 'Terug naar de agentsuite', en: 'Back to the agent suite' },
} satisfies PortalDict;
