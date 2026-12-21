/**
 * Le chat de configuration vit dans un panneau GLOBAL (ouvert de n'importe
 * quelle page), la page Réceptionniste garde sa propre copie des réglages.
 * Quand le chat écrit quelque chose, il le dit par cet événement, et la page
 * ouverte derrière se relit.
 */
export const RECEPTIONIST_CHANGED = 'qw:receptionist-changed';

export function announceReceptionistChanged(): void {
  window.dispatchEvent(new Event(RECEPTIONIST_CHANGED));
}
