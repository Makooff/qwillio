# Contrat partenaire fiduciaire Qwillio — 1 page

**Format d'impression** : ouvrir dans Notion / Google Docs / VS Code puis exporter en PDF. Une page A4, police 10 pt.

Ce contrat est délibérément court pour lever tout frein à la signature. Il couvre l'essentiel : commission, durée, résiliation, confidentialité, RGPD, loi applicable.

---

## Contrat de partenariat commercial — Qwillio

**Entre**

**{{Prénom_Nom_Fondateur}}**, agissant en son nom propre sous le nom commercial **Qwillio**, domicilié(e) à {{Adresse_Fondateur}},
ci-après dénommé "Qwillio",

**et**

**{{Raison_Sociale_Partenaire}}**, société de droit {{Pays}}, numéro d'entreprise {{Numero_Entreprise}}, siège social à {{Adresse}}, représentée par {{Nom_Representant}},
ci-après dénommée "le Partenaire".

**Il est convenu ce qui suit.**

---

**Article 1 - Objet.** Le Partenaire recommande à ses clients l'utilisation de la solution logicielle Qwillio (réceptionniste téléphonique par intelligence artificielle, en français, néerlandais et anglais). En contrepartie, Qwillio verse au Partenaire une commission récurrente sur les abonnements souscrits par ses clients recommandés.

**Article 2 - Commission.** Qwillio verse au Partenaire **20 %** du montant hors TVA de chaque facture d'abonnement payée par chaque client recommandé, tant que ce client reste abonné à Qwillio. Aucun plafond, aucun palier. La commission court à partir du premier paiement effectif du client (fin de la période d'essai de 7 jours). Les frais d'installation ponctuels et les factures remboursées n'y donnent pas droit.

**Article 3 - Suivi et paiement.** Chaque client recommandé s'inscrit à l'aide du code partenaire fourni. Le tracking est automatique. Qwillio adresse au Partenaire, chaque mois, le relevé des clients recommandés et des commissions dues. Le versement s'effectue par virement bancaire le mois suivant l'encaissement, sur facture du Partenaire.

**Article 4 - Durée et résiliation.** Le contrat est conclu pour une durée indéterminée. Il peut être résilié à tout moment par l'une ou l'autre partie par simple notification écrite, moyennant un préavis de 30 jours. En cas de résiliation, les commissions dues au titre des clients déjà recommandés continuent d'être versées tant que ces clients restent abonnés.

**Article 5 - Non exclusivité.** Le Partenaire conserve la liberté de recommander toute autre solution concurrente sans restriction. De la même manière, Qwillio conserve la liberté de conclure d'autres partenariats.

**Article 6 - Confidentialité.** Chaque partie s'engage à ne pas divulguer les informations commerciales, techniques ou financières échangées dans le cadre du présent contrat. Cette obligation reste en vigueur pendant deux ans après la fin du contrat.

**Article 7 - Protection des données.** Qwillio traite les données personnelles conformément au RGPD (règlement UE 2016/679). Aucune donnée personnelle des clients du Partenaire n'est transférée hors de l'Espace économique européen. La liste des sous-traitants est disponible sur qwillio.com/gdpr.

**Article 8 - Loi applicable et juridiction.** Le présent contrat est soumis au droit belge. Tout litige relatif à son exécution ou à son interprétation relève de la compétence exclusive des tribunaux de l'arrondissement judiciaire de Bruxelles.

**Article 9 - Modifications et transfert.** Toute modification du présent contrat doit faire l'objet d'un avenant signé par les deux parties. Qwillio peut transférer le contrat à la société qui exploitera Qwillio, en en informant le Partenaire par écrit ; les commissions acquises sont maintenues à l'identique.

---

Fait à {{Ville_Signature}}, le {{Date_Signature}}, en deux exemplaires originaux.

|  |  |
|---|---|
| **Pour Qwillio** | **Pour {{Raison_Sociale_Partenaire}}** |
| Nom : | Nom : |
| Fonction : | Fonction : |
| Signature : | Signature : |

---

## Notes pour l'usage interne (à supprimer avant envoi)

- Personnaliser les variables `{{...}}` avant chaque envoi.
- Le taux de 20 % est celui que porte le code (`Agency.commissionPct`, `agency.service.ts`) et celui qu'annonce la page qwillio.com/partenaires-fiduciaires. Ne pas en écrire un autre ici.
- Article 3 : il n'y a pas encore d'espace en ligne pour les cabinets (le tableau de bord affilié sert aux particuliers, à 30 %). Le relevé mensuel se fait à la main.
- Qwillio n'est pas encore une société : le fondateur signe en son nom, l'article 9 permet de transférer le contrat à la société une fois créée.
- Article 8 : si le partenaire est français, la loi belge reste possible ; ne la changer que s'il le demande.
- Ce contrat n'est pas un contrat d'agent commercial : le partenaire recommande, il ne représente pas Qwillio. C'est voulu, pour éviter l'indemnité de fin de contrat du statut d'agent.
