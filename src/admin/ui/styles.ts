/**
 * Stile der gemeinsamen Bausteine (Präfix „eda-“ = EmDash Admin). Nutzt die Kumo-Variablen des EmDash-Admins
 * (hell/dunkel) mit neutralen Rückfallwerten, wie das Design-System-Plugin. Ohne Abhängigkeit zum Plugin.
 */
export const UI_CSS = `
.eda{--eda-bg:var(--color-kumo-base,#fff);--eda-elev:var(--color-kumo-elevated,#fafafa);--eda-line:var(--color-kumo-line,#e5e5e5);
--eda-text:var(--text-color-kumo-default,#171717);--eda-sub:var(--text-color-kumo-subtle,#5f5f5f);--eda-brand:var(--color-kumo-brand,#2563eb);
--eda-danger:var(--text-color-kumo-danger,#dc2626);--eda-warn:var(--color-kumo-warning,#b45309);--eda-ok:var(--color-kumo-success,#15803d);
--eda-fill:var(--color-kumo-fill,#f4f4f5);--eda-tint:color-mix(in srgb,var(--eda-brand) 9%,transparent);--eda-r:8px;
color:var(--eda-text);font-size:14px;line-height:1.45;container:eda/inline-size;position:relative}
/* position:relative ist nötig: Sonst hängen die absolut gesetzten Texte für Screenreader (.eda-sr) am Rahmen von EmDash
   statt am Scrollbereich, der Rahmen wird höher als das Fenster und verrutscht beim Fokussieren samt Kopfzeile */
.eda *{box-sizing:border-box}
.eda :focus-visible{outline:2px solid var(--eda-brand);outline-offset:2px}
.eda-sr{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* Kopfzeile: über das Innenpolster des EmDash-Scrollbereichs (24px) ziehen */
.eda-head{position:sticky;top:-24px;z-index:6;display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;justify-content:space-between;
margin:-24px -24px 20px;padding:30px 24px 14px;background:var(--eda-elev);border-bottom:1px solid var(--eda-line)}
.eda-head__left{display:flex;flex-direction:column;gap:2px;min-width:0}
.eda-head__right{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.eda-head__right .eda-btn--icon{min-height:36px;width:36px}
.eda-head__title{display:flex;gap:10px;align-items:center;flex-wrap:wrap;min-width:0}
.eda-head__title h2{font-size:20px;font-weight:700;margin:0;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60ch}
.eda-crumbs ol{display:flex;flex-wrap:wrap;gap:6px;list-style:none;margin:0;padding:0;font-size:12px;color:var(--eda-sub)}
.eda-crumbs li+li::before{content:"›";margin-right:6px;color:var(--eda-sub)}
.eda-crumbs button{background:none;border:0;padding:0;font:inherit;color:inherit;cursor:pointer}
.eda-crumbs button:hover{color:var(--eda-text);text-decoration:underline}
.eda-status{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--eda-sub);margin-right:4px}
.eda-status::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--eda-ok)}
.eda-status--dirty{color:var(--eda-text);font-weight:500}
.eda-status--dirty::before{background:var(--eda-warn)}

/* Raster: Navigation · Inhalt */
.eda-shell{display:grid;grid-template-columns:200px minmax(0,1fr);gap:24px;align-items:start}
@container eda (max-width:820px){.eda-shell{grid-template-columns:minmax(0,1fr)}.eda-nav{position:static!important;flex-direction:row!important;flex-wrap:wrap}.eda-nav button{width:auto!important;scroll-margin-top:calc(var(--eda-head-h,84px) + 12px)}.eda-nav__sep{display:none}}
/* Klebt 15px unter der Kopfzeile (24px Innenpolster des Scrollbereichs minus 9px): einzeilig 84px, umgebrochen mehr */
.eda-nav{position:sticky;top:calc(var(--eda-head-h,93px) - 9px);display:flex;flex-direction:column;gap:2px}
.eda-nav__sep{height:1px;background:var(--eda-line);margin:10px 4px}
.eda-nav button{display:flex;align-items:center;gap:10px;width:100%;padding:9px 12px;border:0;border-radius:9px;background:none;font:inherit;color:var(--eda-sub);cursor:pointer;text-align:left}
.eda-nav button:hover{color:var(--eda-text);background:var(--eda-fill)}
.eda-nav button[aria-current=page]{color:var(--eda-text);background:var(--eda-fill);font-weight:600}
.eda-nav svg{flex:none}
.eda-nav .eda-badge{margin-left:auto}
.eda-badge{display:inline-block;min-width:18px;padding:0 5px;border-radius:9px;font-size:11px;font-weight:700;line-height:18px;text-align:center;background:var(--eda-danger);color:var(--eda-bg)}
/* Das Orange von EmDash ist hell wie dunkel zu hell für weiße Schrift */
.eda-badge--warn{background:var(--color-kumo-warning,#f59e0b);color:#1c1200}
.eda-main{display:flex;flex-direction:column;gap:16px;min-width:0;container:edamain/inline-size}
.eda-pagehead{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap}
.eda-pagehead h2{font-size:18px;font-weight:700;margin:0}
.eda-pagehead__title{display:flex;align-items:center;gap:6px}
.eda-pagehead p{margin:4px 0 0;color:var(--eda-sub);max-width:75ch}

/* Buttons: feste Stufen (§ 11.3) – primary, danger (gefüllt), secondary (Outline), link, icon (Outline) */
.eda-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;padding:6px 14px;margin:0;border-radius:var(--eda-r);border:1px solid var(--eda-line);
background:var(--eda-bg);color:var(--eda-text);font:inherit;font-weight:500;line-height:1.2;cursor:pointer;white-space:nowrap;text-decoration:none}
.eda-btn svg{display:inline-block;flex:none}
.eda-btn:hover:not(:disabled){background:var(--eda-fill);border-color:color-mix(in srgb,var(--eda-text) 25%,var(--eda-line))}
.eda-btn:disabled,.eda-btn[aria-disabled=true]{opacity:.45;cursor:not-allowed}
.eda-btn--secondary{background:transparent}
.eda-btn--primary{background:var(--eda-brand);border-color:var(--eda-brand);color:#fff;min-width:110px}
.eda-btn--primary:hover:not(:disabled){background:var(--eda-brand);border-color:var(--eda-brand);filter:brightness(1.08)}
.eda-btn--danger{background:var(--eda-danger);border-color:var(--eda-danger);color:#fff;min-width:110px}
.eda-btn--danger:hover:not(:disabled){background:var(--eda-danger);border-color:var(--eda-danger);filter:brightness(1.08)}
/* Hauptbutton mit Pfeil: ein Paar ohne Umbruch, der schmale Spalt dazwischen ist die Trennlinie */
.eda-btnpair{display:inline-flex;gap:1px;max-width:100%}
.eda-btnpair>.eda-btn{border-top-right-radius:0;border-bottom-right-radius:0}
.eda-btnpair .eda-btnpair__more{min-width:0;width:32px;padding:0;border-top-left-radius:0;border-bottom-left-radius:0}
/* Fokusrahmen über dem Nachbarn */
.eda-btnpair .eda-btn:focus-visible{position:relative;z-index:1}
.eda-btn--link{border-color:transparent;background:transparent;color:color-mix(in srgb,var(--eda-brand) 60%,var(--eda-text));padding-inline:4px;min-width:0}
.eda-btn--link:hover:not(:disabled){background:transparent;border-color:transparent;text-decoration:underline}
.eda-btn--sm{min-height:30px;padding:3px 10px;font-size:13px}
.eda-btn--sm.eda-btn--primary,.eda-btn--sm.eda-btn--danger{min-width:0}
.eda-btn--icon{min-height:32px;width:32px;padding:0;background:transparent;color:var(--eda-sub)}
.eda-btn--icon:hover:not(:disabled){color:var(--eda-text)}
.eda-btn--icon.eda-btn--sm{min-height:28px;width:28px}
.eda-btn.is-on{background:var(--eda-fill);color:var(--eda-text)}
.eda-btn[aria-pressed=true]{border-color:var(--eda-brand);color:color-mix(in srgb,var(--eda-brand) 60%,var(--eda-text));background:var(--eda-tint)}

/* Chips (Abweichungen). Schrift zur Textfarbe gemischt: mindestens 4,5:1 auf der eigenen Fläche, hell und dunkel */
.eda-chip{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;padding:1px 9px;border-radius:999px;background:var(--eda-fill);color:color-mix(in srgb,var(--eda-sub) 70%,var(--eda-text));white-space:nowrap}
.eda-chip--ok{color:color-mix(in srgb,var(--eda-ok) 50%,var(--eda-text));background:color-mix(in srgb,var(--eda-ok) 12%,transparent)}
.eda-chip--warn{color:color-mix(in srgb,var(--eda-warn) 40%,var(--eda-text));background:color-mix(in srgb,var(--eda-warn) 13%,transparent)}
.eda-chip--error{color:color-mix(in srgb,var(--eda-danger) 70%,var(--eda-text));background:color-mix(in srgb,var(--eda-danger) 12%,transparent)}
.eda-chip--info{color:color-mix(in srgb,var(--eda-brand) 60%,var(--eda-text));background:var(--eda-tint)}
.eda-chip--mini{font-size:10px;padding:0 6px;margin-left:6px}
.eda-chip--link{border:0;margin:0;font-family:inherit;line-height:inherit;cursor:pointer;text-decoration:none}
.eda-chip--link svg{display:inline-block;margin-right:-3px;opacity:.7}
.eda-chip--link:hover{text-decoration:underline;filter:brightness(.95)}
.eda-chip--link:hover svg{opacity:1}

/* Karten */
.eda-card{border:1px solid var(--eda-line);border-radius:12px;background:var(--eda-bg);padding:16px;display:flex;flex-direction:column;gap:14px;margin:0}
.eda-card--flush{padding:0;overflow:hidden;gap:0}
.eda-card h3{font-size:15px;font-weight:600;margin:0}
.eda-card__head{display:flex;justify-content:space-between;align-items:flex-start;gap:8px 12px;flex-wrap:wrap}
.eda-card--flush>.eda-card__head{padding:14px 16px;border-bottom:1px solid var(--eda-line)}
.eda-card__titles{min-width:0;flex:1 1 240px}
.eda-card__title{display:flex;align-items:center;gap:6px;min-height:28px}
.eda-card__actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.eda-card__intro{margin:3px 0 0;color:var(--eda-sub);font-size:13px;max-width:70ch}
/* Der Zuschnitt an den runden Ecken darf ein offenes Info-Fenster oder Menü nicht abschneiden */
.eda-card--flush:has(.eda-pop),.eda-group--card:has(.eda-pop){overflow:visible}

/* Listen */
.eda-group{display:flex;flex-direction:column;gap:8px}
/* Fokussierte Felder und angesprungene Gruppen halten unter der festen Kopfzeile; ihre Höhe misst der Rahmen */
.eda-group,.eda-main :is(a,button,input,select,textarea,summary,[tabindex],[contenteditable]){scroll-margin-top:calc(var(--eda-head-h,84px) + 12px)}
/* Eingabefelder: mehr Abstand, damit der Feldname darüber (am Handy bis zu zwei Zeilen) mit sichtbar ist */
.eda-main :is(input,select,textarea,[contenteditable]){scroll-margin-top:calc(var(--eda-head-h,84px) + 48px)}
.eda-group:focus{outline:none}
.eda-group__title{display:flex;align-items:center;gap:8px;margin:6px 0 0;padding:0 16px 2px;font-size:13px;font-weight:600;color:var(--eda-sub);text-transform:uppercase;letter-spacing:.04em}
.eda-group__count{font-weight:500;text-transform:none;letter-spacing:0}
.eda-group__toggle{display:inline-flex;align-items:center;gap:8px;margin:-4px -6px;padding:4px 6px;border:0;border-radius:6px;background:none;color:inherit;font:inherit;text-transform:inherit;letter-spacing:inherit;cursor:pointer}
.eda-group__toggle:hover{color:var(--eda-text);background:var(--eda-fill)}
.eda-group__toggle:focus-visible{outline:2px solid var(--eda-brand);outline-offset:2px}
.eda-group__body{display:flex;flex-direction:column;gap:14px}
.eda-group__body[hidden]{display:none}
/* Gruppe als Card (ab 0.5.4): Kopfzeile ist der Button, Zusammenfassung rechts, ohne Linie zum Inhalt */
.eda-group--card{gap:0;border:1px solid var(--eda-line);border-radius:12px;background:var(--eda-bg);overflow:hidden}
.eda-group__head{margin:0;padding:0;font-size:14px;font-weight:600;color:var(--eda-text);text-transform:none;letter-spacing:0}
.eda-group__headbtn{display:flex;align-items:center;gap:8px;width:100%;min-height:48px;margin:0;padding:12px 16px;border:0;border-radius:11px;background:none;color:inherit;font:inherit;text-align:left;box-sizing:border-box}
button.eda-group__headbtn{cursor:pointer}
button.eda-group__headbtn:hover{background:var(--eda-fill)}
button.eda-group__headbtn[aria-expanded=true]{border-radius:11px 11px 0 0}
.eda .eda-group__headbtn:focus-visible{outline:2px solid var(--eda-brand);outline-offset:-2px}
.eda-group__headbtn>svg{flex:none;color:var(--eda-sub)}
.eda-group__name{flex:none;max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.eda-group__summary{flex:0 1 auto;min-width:0;margin-left:auto;padding-left:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:400;color:var(--eda-sub);text-align:right}
.eda-group__name .eda-group__count{margin-left:8px;color:var(--eda-sub)}
/* Schmal: Die Zusammenfassung bricht um, statt abgeschnitten zu werden; passt sie nicht daneben, steht sie unter dem Titel */
@container edamain (max-width:560px){.eda-group__headbtn{flex-wrap:wrap;row-gap:4px}.eda-group__name{flex:1 1 0;min-width:45%;max-width:none;white-space:normal;overflow-wrap:anywhere}.eda-group__summary{flex:0 1 auto;margin:0;padding:0;white-space:normal;overflow-wrap:anywhere;text-align:left}button.eda-group__headbtn .eda-group__summary{padding-left:24px}}
.eda-group__cardbody[hidden]{display:none}
.eda-group__content{padding:0 16px 16px}
.eda-groupstack{display:flex;flex-direction:column;gap:8px}
.eda-subgroup{display:flex;flex-direction:column;gap:6px}
.eda-subgroup__title{display:flex;align-items:center;gap:6px;margin:0;padding:0 16px;font-size:12px;font-weight:600;color:var(--eda-sub)}
.eda-rows{list-style:none;margin:0;padding:0}
.eda-rows li+li{border-top:1px solid color-mix(in srgb,var(--eda-line) 70%,transparent)}
.eda-row{display:grid;grid-template-columns:var(--eda-row-cols,auto minmax(0,1fr) auto auto);gap:14px;align-items:center;width:100%;min-height:56px;margin:0;padding:12px 16px;border:0;background:none;font:inherit;color:inherit;text-align:left;text-decoration:none;cursor:pointer}
.eda-row--noicon{grid-template-columns:var(--eda-row-cols,minmax(0,1fr) auto auto)}
.eda-row--static{cursor:default}
.eda-row:not(.eda-row--static):hover{background:var(--eda-elev)}
.eda-row:focus-visible{outline-offset:-2px}
.eda-row svg{display:inline-block}
.eda-row__icon{display:grid;place-items:center;width:32px;height:32px;border-radius:8px;background:var(--eda-fill);color:var(--eda-sub)}
.eda-row__text{display:flex;flex-direction:column;gap:1px;min-width:0}
.eda-row__text strong{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.eda-row__sub{font-size:13px;color:var(--eda-sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.eda-row__cell{font-size:13px;font-variant-numeric:tabular-nums;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.eda-row__badges{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.eda-row__badges:empty{display:block}
.eda-row__edit{color:var(--eda-sub);opacity:.55;display:grid;place-items:center;width:28px}
.eda-row:hover .eda-row__edit,.eda-row:focus-visible .eda-row__edit{opacity:1;color:var(--eda-text)}
/* Art über dem Titel, Hinweise darunter, Bild oder Symbol in 48 px */
.eda-row__eyebrow{font-size:12px;line-height:1.3;color:var(--eda-sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.eda-row__hints{display:flex;flex-wrap:wrap;gap:0 12px;font-size:12px;line-height:1.4;color:var(--eda-text)}
.eda-row__hint{position:relative;min-width:0;padding-left:12px}
.eda-row__hint::before{content:"";position:absolute;left:0;top:calc(.7em - 3.5px);width:7px;height:7px;border-radius:50%;background:var(--eda-warn)}
.eda-row__hint--error::before{background:var(--eda-danger)}
.eda-row__hint--ok::before{background:var(--eda-ok)}
.eda-row__hint--neutral::before{background:var(--eda-sub)}
.eda-row--lg{padding-block:8px}
.eda-row__icon--lg{width:48px;height:48px}
.eda-row__img{display:block;width:100%;height:100%;object-fit:cover;border-radius:inherit}
@container edamain (max-width:560px){.eda-row{grid-template-columns:auto minmax(0,1fr) auto}.eda-row--noicon{grid-template-columns:minmax(0,1fr) auto}.eda-row__cell,.eda-row__badges{grid-column:2/-2;justify-content:flex-start}.eda-row--noicon .eda-row__cell,.eda-row--noicon .eda-row__badges{grid-column:1/-2}.eda-row__badges:empty{display:none}.eda-row__sub{white-space:normal;overflow-wrap:anywhere}}
.eda-empty{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:20px 16px;border:1px dashed var(--eda-line);border-radius:12px;color:var(--eda-sub)}
.eda-empty p{margin:0}

/* Werkzeugleiste über Listen (§ 11.5) */
.eda-ltb{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.eda-ltb__search{position:relative;display:flex;align-items:center;flex:0 1 280px;min-width:180px;margin:0}
.eda-ltb__search svg{position:absolute;left:10px;color:var(--eda-sub);pointer-events:none;display:block}
.eda-ltb__search input{width:100%;min-height:36px;margin:0;padding:6px 10px 6px 34px;border:1px solid var(--eda-line);border-radius:var(--eda-r);background:var(--eda-bg);color:var(--eda-text);font:inherit}
.eda-ltb__chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.eda-ltb__end{display:flex;gap:12px;align-items:center;margin-left:auto}
.eda-ltb__count{font-size:13px;color:var(--eda-sub);white-space:nowrap}
.eda-ltb__sort{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--eda-sub)}
.eda-ltb__sort select{min-height:32px;margin:0;padding:3px 8px;border:1px solid var(--eda-line);border-radius:var(--eda-r);background:var(--eda-bg);color:var(--eda-text);font:inherit;font-size:13px}
.eda-fchip{display:inline-flex;align-items:center;gap:4px;min-height:30px;margin:0;padding:3px 10px;border:1px dashed var(--eda-line);border-radius:999px;background:transparent;color:var(--eda-sub);font:inherit;font-size:13px;cursor:pointer;white-space:nowrap}
.eda-fchip svg{display:block;flex:none}
.eda-fchip:hover{color:var(--eda-text);border-color:color-mix(in srgb,var(--eda-text) 30%,var(--eda-line))}
.eda-fchip.is-on{border-style:solid;border-color:var(--eda-brand);background:var(--eda-tint);color:color-mix(in srgb,var(--eda-brand) 60%,var(--eda-text));font-weight:600;padding-right:4px;cursor:default}
.eda-fchip__x{display:grid;place-items:center;width:22px;height:22px;margin:0;padding:0;border:0;border-radius:50%;background:transparent;color:inherit;cursor:pointer}
.eda-fchip__x:hover{background:color-mix(in srgb,var(--eda-brand) 18%,transparent)}

/* Hauptteil + Seitenspalte (§ 11.1) */
.eda-split{display:grid;grid-template-columns:minmax(0,3fr) var(--eda-aside,minmax(260px,1fr));gap:16px;align-items:start}
.eda-split__main,.eda-split__aside{display:flex;flex-direction:column;gap:16px;min-width:0}
.eda-split__aside{position:sticky;top:calc(var(--eda-head-h,93px) - 9px)}
.eda-split__aside--scroll{max-height:calc(100vh - 120px);overflow:auto}
@container eda (max-width:1100px){.eda-split{grid-template-columns:minmax(0,1fr)}.eda-split__aside{position:static;max-height:none;overflow:visible}}

/* Info-Button (§ 11.4) */
.eda-info{vertical-align:middle}
.eda-info__btn{display:grid;place-items:center;width:24px;height:24px;margin:0;padding:0;border:0;border-radius:50%;background:transparent;color:var(--eda-sub);cursor:pointer}
.eda-info__btn svg{display:block}
.eda-info__btn:hover,.eda-info__btn[aria-expanded=true]{color:var(--eda-brand);background:var(--eda-tint)}
.eda-pop.eda-info__pop{width:min(340px,calc(100vw - 48px));padding:12px 40px 12px 14px;font-size:13px;line-height:1.5;font-weight:400;text-transform:none;letter-spacing:0;color:var(--eda-text);white-space:normal}
.eda-info__pop:focus{outline:none}
.eda-info__pop:focus-visible{outline:2px solid var(--eda-brand);outline-offset:2px}
.eda-info__title{margin:0 0 4px;font-weight:600}
.eda-info__text p{margin:0 0 6px}
.eda-info__text p:last-child{margin:0}
.eda-info__text a{color:var(--eda-brand)}
.eda-info__close{position:absolute;top:8px;right:8px}

/* Klickzeilen „Braucht Aktion“ (§ 11.6) */
.eda-alist{display:flex;flex-direction:column;gap:12px}
.eda-alist__empty{margin:0;color:var(--eda-sub)}
.eda-arows{list-style:none;margin:0 -16px;padding:0}
.eda-arows__item+.eda-arows__item{border-top:1px solid color-mix(in srgb,var(--eda-line) 70%,transparent)}
.eda-arow{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center;width:100%;min-height:56px;margin:0;padding:10px 16px;border:0;background:none;font:inherit;color:inherit;text-align:left;text-decoration:none}
a.eda-arow,button.eda-arow{cursor:pointer}
a.eda-arow:hover,button.eda-arow:hover{background:var(--eda-elev)}
.eda-arow:focus-visible{outline-offset:-2px}
.eda-arow svg{display:block}
.eda-arow__icon{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;color:var(--eda-sub);background:var(--eda-fill)}
.eda-arow--ok .eda-arow__icon{color:var(--eda-ok);background:color-mix(in srgb,var(--eda-ok) 12%,transparent)}
.eda-arow--warn .eda-arow__icon{color:var(--eda-warn);background:color-mix(in srgb,var(--eda-warn) 14%,transparent)}
.eda-arow--error .eda-arow__icon{color:var(--eda-danger);background:color-mix(in srgb,var(--eda-danger) 12%,transparent)}
.eda-arow--info .eda-arow__icon{color:var(--eda-brand);background:var(--eda-tint)}
.eda-arow__text{display:flex;flex-direction:column;gap:1px;min-width:0}
.eda-arow__title{font-weight:600}
.eda-arow__meta{font-size:13px;color:var(--eda-sub)}
.eda-arow__go{color:var(--eda-sub)}
.eda-arow__cta{display:flex;align-items:center;gap:4px;font-size:13px;font-weight:600}
/* Schmale Seitenspalte: „Ansehen“ unter den Text, sonst bleibt für lange Titel kein Platz */
.eda-alist{container:edaalist/inline-size}
.eda-arow__text{overflow-wrap:anywhere}
@container edaalist (max-width:300px){.eda-arow__cta{grid-column:2/-1;justify-self:start;margin-top:-8px}}
a.eda-arow:hover .eda-arow__go,button.eda-arow:hover .eda-arow__go{color:var(--eda-text)}
.eda-progress{display:flex;flex-direction:column;gap:6px}
.eda-progress__label{display:flex;justify-content:space-between;gap:8px;font-size:13px;color:var(--eda-sub)}
.eda-progress__label span:last-child{font-variant-numeric:tabular-nums;font-weight:600;color:var(--eda-text)}
.eda-progress__bar{height:6px;border-radius:3px;background:var(--eda-fill);overflow:hidden}
.eda-progress__bar span{display:block;height:100%;border-radius:3px;background:var(--eda-ok)}

/* Umschalter */
.eda-seg{display:inline-flex;align-self:flex-start;width:auto;gap:2px;padding:3px;border-radius:10px;background:var(--eda-fill);max-width:100%;flex-wrap:wrap}
.eda-seg button{display:inline-flex;align-items:center;border:0;border-radius:7px;background:none;color:var(--eda-sub);padding:5px 14px;min-height:30px;font:inherit;font-size:13px;cursor:pointer;white-space:nowrap}
.eda-seg button:hover:not(:disabled){color:var(--eda-text)}
.eda-seg button:disabled{opacity:.5;cursor:not-allowed}
.eda-seg button.is-active{background:var(--eda-bg);color:var(--eda-text);font-weight:600;box-shadow:0 1px 2px rgb(0 0 0/.1),0 0 0 1px rgb(0 0 0/.04)}
.eda-seg--sm button{min-height:26px;padding:3px 10px;font-size:12px}

/* Tab-Leiste: eine Zeile, schmal waagerecht scrollbar mit Verlauf am abgeschnittenen Rand */
.eda-tabs{position:relative;display:flex;flex-wrap:nowrap;column-gap:2px;overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;box-shadow:inset 0 -1px 0 var(--eda-line)}
.eda-tabs.is-cut-start{-webkit-mask-image:linear-gradient(to right,transparent,#000 40px);mask-image:linear-gradient(to right,transparent,#000 40px)}
.eda-tabs.is-cut-end{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 40px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 40px),transparent)}
.eda-tabs.is-cut-start.is-cut-end{-webkit-mask-image:linear-gradient(to right,transparent,#000 40px,#000 calc(100% - 40px),transparent);mask-image:linear-gradient(to right,transparent,#000 40px,#000 calc(100% - 40px),transparent)}
.eda-tabs [role=tab]{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;margin:0;padding:8px 12px;border:0;border-bottom:2px solid transparent;background:none;color:var(--eda-sub);font:inherit;font-size:13px;font-weight:500;white-space:nowrap;cursor:pointer}
.eda-tabs [role=tab]:hover{color:var(--eda-text)}
.eda-tabs [role=tab].is-active{color:var(--eda-text);border-bottom-color:var(--eda-brand)}
.eda .eda-tabs [role=tab]:focus-visible{outline-offset:-2px;border-radius:4px}

/* Schalter */
.eda-switch{appearance:none;-webkit-appearance:none;position:relative;flex:none;width:38px;height:22px;margin:0;border:0;border-radius:11px;background:#767676;cursor:pointer;transition:background .15s}
.eda-switch::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgb(0 0 0/.25);transition:transform .15s}
.eda-switch:checked{background:var(--eda-brand)}
.eda-switch:checked::after{transform:translateX(16px)}
.eda-switch:disabled{opacity:.45;cursor:not-allowed}
@media (prefers-reduced-motion:reduce){.eda-switch,.eda-switch::after{transition:none}}
@media (forced-colors:active){.eda-switch{border:1px solid ButtonText}.eda-switch::after{top:2px;left:2px;background:ButtonText}.eda-switch:checked{background:Highlight}}

/* Popover und Menü */
.eda-pop-wrap{position:relative;display:inline-flex}
.eda-pop{position:absolute;top:calc(100% + 6px);z-index:30;min-width:200px;padding:6px;border:1px solid var(--eda-line);border-radius:10px;background:var(--eda-bg);box-shadow:0 12px 32px rgb(0 0 0/.16)}
.eda-pop--start{left:0}
.eda-pop--end{right:0}
.eda-menu{display:flex;flex-direction:column}
.eda-menu__item{display:flex;align-items:center;gap:8px;padding:7px 10px;border:0;border-radius:6px;background:none;font:inherit;font-size:13px;color:var(--eda-text);text-align:left;cursor:pointer;white-space:nowrap}
.eda-menu__item:hover:not(:disabled),.eda-menu__item:focus-visible{background:var(--eda-fill)}
.eda-menu__item:disabled{opacity:.45;cursor:not-allowed}
.eda-menu__item--danger{color:var(--eda-danger)}
.eda-picker{width:320px}
.eda-picker__title{margin:2px 6px 6px;font-size:12px;font-weight:600;color:var(--eda-sub);text-transform:uppercase;letter-spacing:.04em}
.eda-picker__grid{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.eda-picker__item{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid transparent;border-radius:8px;background:none;font:inherit;font-size:13px;color:var(--eda-text);cursor:pointer;text-align:left}
.eda-picker__item:hover,.eda-picker__item:focus-visible{background:var(--eda-fill);border-color:var(--eda-line)}
.eda-picker__item svg{color:var(--eda-sub);flex:none}

/* Kopier-Button und Format-Leiste */
.eda-copy{position:relative;min-height:26px;width:26px}
.eda-copy.is-done{color:var(--eda-ok)}
.eda-copy__done{position:absolute;right:calc(100% + 4px);top:50%;transform:translateY(-50%);font-size:11px;font-weight:600;color:var(--eda-ok);white-space:nowrap;pointer-events:none}
/* Fenster, wenn der Browser nicht kopiert: liegt über allem, Platz setzt CopyButton (left/top) */
.eda-copy__pop{position:fixed;inset:auto;z-index:60;box-sizing:border-box;width:min(320px,calc(100vw - 16px));margin:0;padding:12px;border:1px solid var(--eda-line);border-radius:10px;background:var(--eda-bg);box-shadow:0 12px 32px rgb(0 0 0/.16);font-size:13px;line-height:1.5;font-weight:400;text-align:left;text-transform:none;letter-spacing:0;color:var(--eda-text);white-space:normal}
.eda-copy__hint{margin:0 32px 8px 0}
.eda-copy__pop .eda-copy__text{display:block;box-sizing:border-box;width:100%;min-height:0;margin:0;padding:6px 8px;border:1px solid var(--eda-line);border-radius:6px;background:var(--eda-fill);color:var(--eda-text);font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere;resize:none}
.eda-copy__close{position:absolute;top:8px;right:8px}
/* Unter 16px zoomt das iPhone beim Antippen in das Feld */
@media (pointer:coarse){.eda-copy__pop .eda-copy__text{font-size:16px}}
.eda-toolbar{display:flex;gap:2px;align-items:center}
.eda-toolbar__btn{display:grid;place-items:center;min-height:26px;width:28px;margin:0;padding:0;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--eda-sub);cursor:pointer}
.eda-toolbar__btn svg{display:block}
.eda-toolbar__btn:hover{color:var(--eda-text);background:var(--eda-fill)}
.eda-toolbar__btn.is-on{background:var(--eda-fill);color:var(--eda-text);border-color:var(--eda-line)}

/* Felder */
.eda-field{display:flex;flex-direction:column;gap:6px;min-width:0}
.eda-field__row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.eda-field__row>input,.eda-field__row>select{flex:1 1 240px}
.eda-label{font-size:13px;font-weight:500}
.eda-label-row{display:flex;align-items:center;gap:6px;min-width:0}
.eda-help{margin:0;font-size:12px;color:var(--eda-sub)}
.eda-error{margin:0;font-size:12px;color:var(--eda-danger)}

/* Dashboard */
.eda-statwrap{container:edastats/inline-size}
.eda-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:0;padding:0}
.eda-stats--1{grid-template-columns:minmax(0,1fr)}
.eda-stats--2{grid-template-columns:repeat(2,minmax(0,1fr))}
.eda-stats--3{grid-template-columns:repeat(3,minmax(0,1fr))}
.eda-stats--4{grid-template-columns:repeat(4,minmax(0,1fr))}
@container edastats (max-width:599px){.eda-stats--4{grid-template-columns:repeat(2,minmax(0,1fr))}.eda-stats--3{grid-template-columns:minmax(0,1fr)}}
@container edastats (max-width:299px){.eda-stats--4,.eda-stats--2{grid-template-columns:minmax(0,1fr)}}
.eda-stat{min-width:0;padding:12px 14px;border:1px solid var(--eda-line);border-radius:10px;background:var(--eda-bg)}
.eda-stat dt{font-size:12px;color:var(--eda-sub)}
.eda-stat dd{margin:2px 0 0;display:flex;flex-direction:column}
.eda-stat strong{font-size:24px;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.2}
.eda-stat dd span{font-size:12px;color:var(--eda-sub)}
.eda-stat--error strong{color:var(--eda-danger)}
.eda-stat--warn strong{color:var(--eda-warn)}
.eda-chart{margin:8px 0 0;display:flex;flex-direction:column;gap:6px}
.eda-chart__svg{width:100%;display:block;overflow:visible}
.eda-chart__axis{stroke:var(--eda-line);stroke-width:1}
.eda-bar--0{fill:var(--eda-brand);background:var(--eda-brand)}
.eda-bar--1{fill:var(--eda-danger);background:var(--eda-danger)}
.eda-chart__labels{display:flex;font-size:11px;color:var(--eda-sub);font-variant-numeric:tabular-nums}
.eda-chart__labels span{flex:1;min-width:0;display:flex;justify-content:center;white-space:nowrap}
.eda-chart__legend{display:flex;gap:14px;font-size:12px;color:var(--eda-sub)}
.eda-chart__legend span{display:inline-flex;align-items:center;gap:6px}
.eda-chart__legend i{display:inline-block;width:10px;height:10px;border-radius:3px}
.eda-shortcuts{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
.eda-shortcut{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center;padding:14px;border:1px solid var(--eda-line);border-radius:12px;background:var(--eda-bg);font:inherit;color:inherit;text-align:left;cursor:pointer}
.eda-shortcut:hover{background:var(--eda-elev);border-color:color-mix(in srgb,var(--eda-text) 22%,var(--eda-line))}
.eda-shortcut__icon{display:grid;place-items:center;width:36px;height:36px;border-radius:9px;background:var(--eda-tint);color:var(--eda-brand)}
.eda-shortcut__text{display:flex;flex-direction:column;gap:1px;min-width:0}
.eda-shortcut__text span{font-size:13px;color:var(--eda-sub)}
.eda-shortcut__go{color:var(--eda-sub)}

/* Bestätigungsdialog (ab 0.4.1) */
/* Position selbst setzen: Grundstyles wie Tailwind-Preflight (*{margin:0}) überschreiben das margin:auto des Browsers */
dialog.eda-confirm{position:fixed;inset:0;margin:auto;height:fit-content;max-height:calc(100dvh - 32px);overflow:auto;width:min(440px,calc(100vw - 32px));padding:0;border:1px solid var(--eda-line);border-radius:12px;background:var(--eda-bg);color:var(--eda-text);
box-shadow:0 24px 64px rgb(0 0 0/.24)}
dialog.eda-confirm::backdrop{background:rgb(0 0 0/.45)}
.eda-confirm form{display:flex;flex-direction:column;gap:12px;padding:20px}
.eda-confirm .eda-confirm__title{margin:0;font-size:17px;font-weight:600;line-height:1.3;letter-spacing:0}
.eda-confirm__text{margin:0;color:var(--eda-sub)}
.eda-confirm__text p{margin:0 0 6px}
.eda-confirm__word{display:flex;flex-direction:column;gap:6px;font-size:13px}
.eda-confirm__word strong{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:600}
.eda-confirm__word input{min-height:36px;padding:6px 10px;border:1px solid var(--eda-line);border-radius:var(--eda-r);background:var(--eda-bg);color:var(--eda-text);font:inherit}
.eda-confirm__error{margin:0;padding:8px 10px;border-radius:var(--eda-r);background:color-mix(in srgb,var(--eda-danger) 10%,transparent);color:var(--eda-danger)}
.eda-confirm__actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:4px}
`;
