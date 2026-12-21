import type { ChatLang } from './chat-engine.service';
import { websiteFromEmail, normaliseWebsite } from '../admin-copilot-intake';
import { brandWrap, brandTitle, brandText, brandCard, brandSmall, brandButton } from '../email-template';

/**
 * Ce que le gérant envoie à la personne qui gère son site. Il ne sait pas
 * coller un script, et il n'a pas à le savoir: le courriel porte la ligne à
 * coller, où la coller selon l'outil du site, et le lien sans code en repli.
 */

export function widgetSnippet(scriptUrl: string, publicKey: string): string {
  return `<script src="${scriptUrl}" data-key="${publicKey}" async></script>`;
}

/** Le domaine à proposer d'office: le site déclaré à l'inscription, sinon celui d'un courriel pro. */
export function suggestedDomain(website: string | null | undefined, email: string | null | undefined): string | null {
  const url = (website && normaliseWebsite(website)) || websiteFromEmail(email);
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const COPY: Record<ChatLang, {
  subject: (b: string) => string; title: string; intro: (b: string) => string; snippet: string;
  where: string; platforms: [string, string][]; domain: (d: string) => string; link: string; linkCta: string; footer: string;
}> = {
  fr: {
    subject: (b) => `Ajouter le chat de ${b} sur le site`,
    title: 'Une ligne à coller sur le site',
    intro: (b) => `${b} vous demande d'ajouter son réceptionniste écrit sur son site. Il répond aux visiteurs, prend les demandes et les rendez-vous. Il suffit de coller la ligne ci-dessous une fois, sur toutes les pages.`,
    snippet: 'La ligne à coller',
    where: 'Où la coller',
    platforms: [
      ['WordPress', 'Apparence > Éditeur de thème > footer.php, juste avant </body>. Ou l’extension « WPCode » > Pied de page.'],
      ['Wix', 'Paramètres > Code personnalisé > Ajouter un code, « Corps, fin », sur toutes les pages.'],
      ['Shopify', 'Boutique en ligne > Thèmes > Modifier le code > theme.liquid, juste avant </body>.'],
      ['Squarespace', 'Paramètres > Avancé > Injection de code > Pied de page.'],
      ['Webflow', 'Paramètres du site > Code personnalisé > Code du pied de page, puis publier.'],
      ['Jimdo', 'Paramètres > Modifier le head > coller la ligne (offres payantes).'],
      ['Site sur mesure', 'Dans le gabarit commun à toutes les pages, juste avant </body>.'],
    ],
    domain: (d) => `Le chat ne s'affiche que sur les domaines autorisés dans le portail. Domaine enregistré : ${d}.`,
    link: 'Pas d’accès au site ? Le chat existe aussi en lien, à mettre derrière un bouton « Écrivez-nous » :',
    linkCta: 'Ouvrir le lien du chat',
    footer: 'Ce courriel a été envoyé depuis le portail Qwillio, à la demande du commerce.',
  },
  nl: {
    subject: (b) => `De chat van ${b} op de website zetten`,
    title: 'Eén regel om op de website te plakken',
    intro: (b) => `${b} vraagt u om de geschreven receptionist op de website te zetten. Hij antwoordt bezoekers en neemt aanvragen en afspraken aan. Plak de regel hieronder één keer, op alle pagina's.`,
    snippet: 'De regel om te plakken',
    where: 'Waar plakken',
    platforms: [
      ['WordPress', 'Weergave > Thema-editor > footer.php, net vóór </body>. Of de plugin « WPCode » > Footer.'],
      ['Wix', 'Instellingen > Aangepaste code > Code toevoegen, « Body, einde », op alle pagina’s.'],
      ['Shopify', 'Webwinkel > Thema’s > Code bewerken > theme.liquid, net vóór </body>.'],
      ['Squarespace', 'Instellingen > Geavanceerd > Code-injectie > Footer.'],
      ['Webflow', 'Site-instellingen > Aangepaste code > Footer-code, daarna publiceren.'],
      ['Jimdo', 'Instellingen > Head bewerken > de regel plakken (betaalde formules).'],
      ['Eigen website', 'In de gemeenschappelijke sjabloon van alle pagina’s, net vóór </body>.'],
    ],
    domain: (d) => `De chat verschijnt alleen op de domeinen die in het portaal zijn toegelaten. Geregistreerd domein: ${d}.`,
    link: 'Geen toegang tot de website? De chat bestaat ook als link, achter een knop « Schrijf ons »:',
    linkCta: 'De chatlink openen',
    footer: 'Deze e-mail is verzonden vanuit het Qwillio-portaal, op vraag van de zaak.',
  },
  en: {
    subject: (b) => `Adding the ${b} chat to the website`,
    title: 'One line to paste on the website',
    intro: (b) => `${b} is asking you to add their written receptionist to the website. It answers visitors and takes requests and bookings. Paste the line below once, on every page.`,
    snippet: 'The line to paste',
    where: 'Where to paste it',
    platforms: [
      ['WordPress', 'Appearance > Theme editor > footer.php, just before </body>. Or the "WPCode" plugin > Footer.'],
      ['Wix', 'Settings > Custom code > Add code, "Body, end", on all pages.'],
      ['Shopify', 'Online store > Themes > Edit code > theme.liquid, just before </body>.'],
      ['Squarespace', 'Settings > Advanced > Code injection > Footer.'],
      ['Webflow', 'Site settings > Custom code > Footer code, then publish.'],
      ['Jimdo', 'Settings > Edit head > paste the line (paid plans).'],
      ['Custom site', 'In the template shared by every page, just before </body>.'],
    ],
    domain: (d) => `The chat only shows on the domains allowed in the portal. Registered domain: ${d}.`,
    link: 'No access to the site? The chat also exists as a link, for a "Write to us" button:',
    linkCta: 'Open the chat link',
    footer: 'This email was sent from the Qwillio portal, at the business’s request.',
  },
};

export function installInstructionsEmail(opts: {
  lang: ChatLang; businessName: string; snippet: string; chatLinkUrl: string; domains: string[];
}): { subject: string; html: string } {
  const c = COPY[opts.lang];
  const business = opts.businessName.trim() || 'Qwillio';
  const code = `<pre style="margin:0;white-space:pre-wrap;word-break:break-all;font-family:ui-monospace,Menlo,monospace;font-size:13px;line-height:1.5;color:#1D1D1F">${esc(opts.snippet)}</pre>`;
  const steps = c.platforms
    .map(([name, how]) => `<tr><td style="padding:6px 12px 6px 0;vertical-align:top;font-weight:600;white-space:nowrap">${esc(name)}</td><td style="padding:6px 0;vertical-align:top">${esc(how)}</td></tr>`)
    .join('');
  const body = [
    brandTitle(c.title),
    brandText(esc(c.intro(business))),
    brandText(`<strong>${esc(c.snippet)}</strong>`),
    brandCard(code),
    brandText(`<strong>${esc(c.where)}</strong>`),
    `<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.5;color:#504B45;margin:0 0 16px">${steps}</table>`,
    opts.domains.length ? brandSmall(esc(c.domain(opts.domains.join(', ')))) : '',
    brandText(esc(c.link)),
    brandButton(esc(c.linkCta), esc(opts.chatLinkUrl)),
    brandSmall(esc(c.footer)),
  ].join('\n');
  return { subject: c.subject(business), html: brandWrap({ title: esc(c.subject(business)), preheader: esc(c.title), body, lang: opts.lang }) };
}
