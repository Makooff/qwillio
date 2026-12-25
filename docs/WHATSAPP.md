# L'IA répond sur WhatsApp

Le numéro mobile du client (04xx) sert aux appels, aux SMS et à WhatsApp. Une
fois le numéro inscrit chez WhatsApp, le client allume « Réponse sur WhatsApp »
dans Réceptionniste › Chat. L'IA lit le texte, les photos et les messages
vocaux, répond, et réserve dans le même agenda.

## Inscrire un numéro (une fois par client)

1. Console Twilio, **Messaging › Senders › WhatsApp senders › Create new sender**.
2. Choisir le numéro du client. La première fois, Meta demande de se connecter
   et de créer (ou choisir) un compte WhatsApp Business.
3. Donner le nom affiché : celui du commerce. Meta le vérifie.
4. Le code de vérification arrive par appel ou par SMS **sur ce numéro**, donc
   chez nous : le lire dans la console Twilio (journal des messages) ou dans la
   transcription de l'appel.
5. Quand le statut est **Online** : `npm run phone:whatsapp` (lecture), puis
   `npm run phone:whatsapp -- --confirm`, qui pose l'adresse où arrivent les
   messages.

Sans l'étape 5, un message est reçu par Twilio et ne va nulle part, sans erreur.

## À savoir

- Un numéro déjà utilisé dans l'application WhatsApp du commerçant ne peut pas
  être inscrit tel quel. On inscrit donc la ligne Qwillio, pas son mobile.
- L'IA ne fait que **répondre**. Écrire le premier (rappels, confirmations)
  demande des modèles approuvés par Meta : `WHATSAPP_TEMPLATE_SIDS`.
- STOP vaut pour les deux canaux : la liste d'opposition est commune.
- Les photos et les messages vocaux ne sont pas gardés chez nous, seulement le
  texte. Twilio garde le fichier reçu selon les réglages du compte.
