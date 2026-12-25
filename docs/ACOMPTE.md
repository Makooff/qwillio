# L'acompte par SMS

Après une réservation, le client reçoit un lien de paiement. L'argent va
directement sur le compte Stripe du commerce : Qwillio ne l'encaisse jamais et
ne prend aucune commission.

## À faire une fois, par Qwillio

Dans le tableau de bord Stripe de Qwillio, ouvrir **Connect**, l'activer et
remplir le profil de la plateforme. Sans cela, le bouton « Connecter Stripe »
répond « Stripe n'a pas pu être ouvert ».

## À faire par chaque commerce

Réceptionniste › Rappels et avis › Acompte par SMS : connecter Stripe (le
propriétaire du compte seulement), choisir le montant, allumer.

## Règles

- Forfaits Pro et Enterprise, comme les autres SMS de « Remplir l'agenda ».
- Un acompte par rendez-vous. Le déplacer ne le redemande pas.
- Impayé, il n'annule rien : l'état se lit sur le rendez-vous.
- Annuler le rendez-vous ferme le lien. Un acompte déjà payé se rembourse
  depuis le Stripe du commerce.
- « Payé » est relu chez Stripe au retour du client, puis toutes les heures
  pendant trois jours. Aucun webhook à créer.
- La réceptionniste ne l'annonce pas au téléphone : c'est le SMS qui l'explique.
