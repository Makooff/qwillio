/**
 * `/widget.js`: le widget de chat à coller sur le site d'un client.
 *
 * Sans dépendance, dans un Shadow DOM pour que la feuille de style du site
 * ne le touche pas et qu'il ne touche pas la sienne. La langue suit l'attribut
 * `lang` de la page, la couleur vient des réglages du client.
 */
export function widgetScript(apiBase: string): string {
  const api = JSON.stringify(apiBase.replace(/\/+$/, ''));
  return `(function(){
"use strict";
var s=document.currentScript;if(!s)return;var key=s.getAttribute("data-key");if(!key||window.__qwillioChat)return;window.__qwillioChat=1;
var API=${api}+"/api/chat-widget/"+encodeURIComponent(key);
var L=(document.documentElement.lang||"fr").slice(0,2).toLowerCase();L=L==="nl"||L==="en"?L:"fr";
var T={fr:{open:"Ouvrir le chat",close:"Fermer le chat",ph:"Votre message",send:"Envoyer",ai:"Assistant IA de ",err:"Le message n'est pas parti. Réessayez dans un instant.",hi:"Bonjour, comment puis-je vous aider ?"},
nl:{open:"Chat openen",close:"Chat sluiten",ph:"Uw bericht",send:"Versturen",ai:"AI-assistent van ",err:"Het bericht is niet verstuurd. Probeer het zo opnieuw.",hi:"Goedendag, hoe kan ik u helpen?"},
en:{open:"Open chat",close:"Close chat",ph:"Your message",send:"Send",ai:"AI assistant for ",err:"The message was not sent. Please try again in a moment.",hi:"Hello, how can I help you?"}}[L];
function store(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}}
var vid=store("qwc_v_"+key);if(!vid){vid=Math.random().toString(36).slice(2)+Date.now().toString(36);store("qwc_v_"+key,vid)}
var conv=store("qwc_c_"+key)||"";
fetch(API+"/config?lang="+L).then(function(r){return r.ok?r.json():null}).then(function(c){if(c&&c.enabled)mount(c)}).catch(function(){});
function el(t,a,txt){var e=document.createElement(t);for(var k in a)e.setAttribute(k,a[k]);if(txt)e.textContent=txt;return e}
function mount(c){
var host=el("div",{});host.style.cssText="position:fixed;right:20px;bottom:20px;z-index:2147483000";document.body.appendChild(host);
var root=host.attachShadow?host.attachShadow({mode:"open"}):host;var col=/^#[0-9a-fA-F]{6}$/.test(c.color)?c.color:"#7A5FFF";
var st=el("style");st.textContent="*{box-sizing:border-box;font-family:Outfit,system-ui,sans-serif}"+
".b{width:56px;height:56px;border-radius:50%;border:0;background:"+col+";color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 20px rgba(0,0,0,.18);transition:transform .15s cubic-bezier(.23,1,.32,1)}.b:active{transform:scale(.97)}"+
".p{position:absolute;right:0;bottom:68px;width:340px;max-width:calc(100vw - 40px);height:460px;max-height:calc(100vh - 110px);background:#FDFCFC;color:#1D1D1F;border:1px solid #E0E0DE;border-radius:14px;display:none;flex-direction:column;overflow:hidden;box-shadow:0 12px 40px rgba(0,0,0,.18)}.p.o{display:flex}"+
".h{padding:12px 14px;background:"+col+";color:#fff;font-size:14px;font-weight:600}.h small{display:block;font-weight:400;opacity:.85;font-size:12px}"+
".m{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px;font-size:14px;line-height:1.4}"+
".m div{max-width:85%;padding:8px 11px;border-radius:12px;white-space:pre-wrap;word-wrap:break-word}.a{background:#EFEFEE;align-self:flex-start}.v{background:"+col+";color:#fff;align-self:flex-end}.e{color:#9a2b2b;font-size:12px;align-self:center}"+
"form{display:flex;gap:6px;padding:10px;border-top:1px solid #E0E0DE}input{flex:1;border:1px solid #E0E0DE;border-radius:10px;padding:9px 10px;font-size:14px;color:#1D1D1F;background:#fff}button.s{border:0;border-radius:10px;padding:0 12px;background:"+col+";color:#fff;font-size:14px;cursor:pointer}button.s:disabled{opacity:.5}";
root.appendChild(st);
var p=el("div",{"class":"p",role:"dialog","aria-label":T.ai+c.businessName});
var hd=el("div",{"class":"h"},c.agentName||c.businessName);hd.appendChild(el("small",{},T.ai+c.businessName));p.appendChild(hd);
var m=el("div",{"class":"m","aria-live":"polite"});p.appendChild(m);
var f=el("form",{});var i=el("input",{type:"text",maxlength:"1000",placeholder:T.ph,"aria-label":T.ph});var sb=el("button",{"class":"s",type:"submit"},T.send);f.appendChild(i);f.appendChild(sb);p.appendChild(f);
var b=el("button",{"class":"b",type:"button","aria-label":T.open,"aria-expanded":"false"});
b.innerHTML='<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
root.appendChild(p);root.appendChild(b);
function add(cls,t){var d=el("div",{"class":cls},t);m.appendChild(d);m.scrollTop=m.scrollHeight}
var greeted=0;
b.onclick=function(){var o=p.classList.toggle("o");b.setAttribute("aria-expanded",o?"true":"false");b.setAttribute("aria-label",o?T.close:T.open);if(o){if(!greeted){add("a",c.greeting||T.hi);greeted=1}i.focus()}};
f.onsubmit=function(ev){ev.preventDefault();var t=i.value.trim();if(!t||sb.disabled)return;add("v",t);i.value="";sb.disabled=true;
fetch(API+"/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({visitorId:vid,conversationId:conv,text:t,lang:L,pageUrl:location.href.slice(0,500)})})
.then(function(r){return r.ok?r.json():null}).then(function(d){if(!d||!d.reply){add("e",T.err);return}if(d.conversationId){conv=d.conversationId;store("qwc_c_"+key,conv)}add("a",d.reply)})
.catch(function(){add("e",T.err)}).then(function(){sb.disabled=false;i.focus()})};
}
})();`;
}
