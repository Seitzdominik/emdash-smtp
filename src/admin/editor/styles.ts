/** Zusätzliche Stile der Seite „E-Mails“ (Präfix sm-, Variablen aus ADMIN_CSS) */
export const EDITOR_CSS = `
.sm-stack{display:flex;flex-direction:column;gap:12px}
/* Spalte darf schmaler werden als ihr Inhalt, sonst ragt eine aufgeklappte Mail am Handy aus der Karte */
.sm-pm,.sm-pm-item,.sm-pm-edit{grid-template-columns:minmax(0,1fr)}
.sm-pm{display:grid;gap:10px}
.sm-pm-item{border:1px solid var(--sm-line);border-radius:10px;padding:10px 12px;display:grid;gap:10px}
.sm-pm-toggle{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;margin:-4px -6px;padding:4px 6px;border:0;border-radius:6px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.sm-pm-toggle:hover{background:var(--sm-fill)}
.sm-pm-toggle svg{flex:none;color:var(--sm-sub)}
.sm-pm-edit{display:grid;gap:12px;padding-top:6px;border-top:1px solid var(--sm-line)}
.sm-field-label{font-weight:500;font-size:13px}
.sm-input--sm{min-height:30px;padding:3px 8px;font-size:13px;width:auto;max-width:100%}
textarea.sm-input{resize:vertical;min-height:60px}
.sm-editor-top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.sm-anrede{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sm-art{display:inline-flex;vertical-align:-3px;margin-right:6px;color:var(--sm-sub)}
.sm-blocks{display:flex;flex-direction:column;gap:4px}
.sm-block{background:var(--sm-bg);border:1px solid var(--sm-line);border-radius:var(--sm-r);padding:8px 12px 12px;display:flex;flex-direction:column;gap:8px}
.sm-block[data-locked]{background:var(--sm-elev);border-style:dashed}
.sm-block[data-invalid]{border-color:var(--sm-danger)}
.sm-block[data-over="before"]{box-shadow:0 -3px 0 var(--sm-brand)}
.sm-block[data-over="after"]{box-shadow:0 3px 0 var(--sm-brand)}
.sm-block-head{display:flex;gap:6px;align-items:center;min-height:32px;margin:0 -4px}
.sm-block-icon{display:grid;place-items:center;width:26px;height:26px;border-radius:7px;background:var(--sm-fill);color:var(--sm-sub);flex:none}
/* Bausteintitel schrumpft nie; gekürzt wird die Bedingung. Nur lange Titel gesperrter Bausteine dürfen kürzen (mit title). */
.sm-block-title{font-size:13px;font-weight:600;white-space:nowrap;flex:none}
.sm-block-head .eda-chip,.sm-block-head .eda-btn--icon{flex:none}
.sm-block-title--long{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.sm-grip{cursor:grab;color:var(--sm-sub);display:grid;place-items:center;padding:2px;user-select:none;opacity:.6}
.sm-grip:hover{opacity:1}
.sm-grip:active{cursor:grabbing}
.sm-danger{color:var(--sm-danger)}
.sm-add-wrap{display:flex;justify-content:center}
.sm-add{display:inline-flex;align-items:center;gap:4px;border:1px dashed var(--sm-line);background:none;color:var(--sm-sub);font:inherit;font-size:12px;padding:2px 10px;border-radius:999px;cursor:pointer;opacity:.55}
.sm-add:hover,.sm-add:focus-visible,.sm-add[aria-expanded=true]{opacity:1;border-color:var(--sm-line);color:var(--sm-brand)}
.sm-cond-wrap{flex:0 1 auto;min-width:0;max-width:260px}
.sm-cond-btn{max-width:100%;min-width:0;font-weight:400}
.sm-cond-btn svg{flex:none}
.sm-cond-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sm-cond-btn.is-on{color:var(--sm-brand);background:color-mix(in srgb,var(--sm-brand) 9%,transparent)}
.sm-cond-pop{display:flex;flex-direction:column;gap:10px;padding:4px;width:300px;max-width:80vw}
.sm-cond-pop select{width:100%}
.sm-err{color:var(--sm-danger);font-size:12px}
.sm-rt{border:1px solid var(--sm-line);border-radius:var(--sm-r);background:var(--sm-bg)}
.sm-rt[data-invalid]{border-color:var(--sm-danger)}
.sm-rt:focus-within{border-color:var(--sm-brand)}
/* Eingabefläche ohne eigenen Fokusrahmen (sonst greift .eda :focus-visible); sichtbar bleibt die Randfarbe am Baustein */
.eda .sm-rt-area:focus,.eda .sm-rt-area:focus-visible{outline:none}
.sm-rt-bar{display:flex;gap:4px;padding:2px 4px;border-bottom:1px solid var(--sm-line)}
.sm-rt-area{min-height:44px;padding:8px 10px;outline:none;white-space:pre-wrap;overflow-wrap:anywhere}
/* Über dem Text liegen Formatleiste und Bausteintitel: beide sollen beim Fokus unter der Kopfzeile sichtbar sein */
.eda-main .sm-rt-area[contenteditable]{scroll-margin-top:calc(var(--eda-head-h,84px) + 96px)}
.sm-rt-area a{color:var(--sm-brand);text-decoration:underline}
.sm-rt-area em,.sm-rt-area i{font-style:italic}
.sm-rt-link{padding:6px;border-top:1px solid var(--sm-line)}
.sm-ph{display:inline-block;padding:0 6px;margin:0 1px;border-radius:5px;background:color-mix(in srgb,var(--sm-brand) 13%,transparent);color:var(--sm-brand);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;line-height:1.6;white-space:nowrap}
.sm-ph-list{display:flex;flex-direction:column;gap:2px;max-height:340px;overflow:auto}
.sm-ph-row{display:flex;align-items:center;gap:2px}
.sm-ph-row .eda-copy{opacity:.5}
.sm-ph-row:hover .eda-copy,.sm-ph-row .eda-copy:focus-visible,.sm-ph-row .eda-copy.is-done{opacity:1}
.sm-ph-item{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;overflow-wrap:anywhere;border:0;background:none;padding:6px;border-radius:6px;font:inherit;color:inherit;cursor:pointer}
.sm-ph-item .sm-ph{white-space:normal}
.sm-ph-item:hover,.sm-ph-item:focus-visible{background:var(--sm-fill)}
.sm-step{display:flex;gap:10px;align-items:flex-start}
.sm-step-n{flex:0 0 26px;height:26px;border-radius:13px;background:var(--sm-fill);display:flex;align-items:center;justify-content:center;font-weight:600;font-size:13px;margin-top:4px}
.sm-preview{gap:10px}
.sm-inbox{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:var(--sm-r);background:var(--sm-fill);min-width:0}
.sm-inbox>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sm-frame{display:block;height:640px;border:1px solid var(--sm-line);border-radius:var(--sm-r);background:#fff;margin:0 auto;max-width:100%}
.sm-textver{margin:0;max-height:640px;overflow:auto;white-space:pre-wrap;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;background:var(--sm-fill);padding:12px;border-radius:var(--sm-r)}
.sm-details summary{cursor:pointer;font-weight:500}
.sm-details[open] summary{margin-bottom:8px}
.sm-versions{container:smversions/inline-size}
.sm-log .sm-version{grid-template-columns:minmax(0,1fr) minmax(0,1.2fr)}
.sm-version>span{min-width:0;overflow-wrap:anywhere}
@container smversions (max-width:440px){.sm-log .sm-version{grid-template-columns:minmax(0,1fr);gap:6px}}
.sm-version .sm-badge{margin-left:6px}
.sm-vorschlag-kopf,.sm-vorschlag li{display:flex;gap:12px;align-items:flex-start}
.sm-vorschlag svg{flex:none}
.sm-vorschlag-kopf>svg{color:var(--sm-warn)}
.sm-vorschlag p{margin:0}
.sm-vorschlag-neu{border-top:1px solid var(--sm-line);padding-top:14px;display:grid;gap:10px}
.sm-vorschlag ul{list-style:none;margin:0;padding:0}
.sm-vorschlag li{padding:12px 0;border-top:1px solid var(--sm-line)}
.sm-vorschlag li:first-child{border-top:0;padding-top:0}
.sm-vorschlag li:last-child{padding-bottom:0}
.sm-vorschlag li>svg{color:var(--sm-sub);margin-top:1px}
.sm-vorschlag li>div{min-width:0;display:grid;gap:2px;overflow-wrap:anywhere}
.sm-vorschlag li strong{font-weight:500}
.sm-ziel{color:var(--sm-text)}
.sm-vorschlag-fuss{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;border-top:1px solid var(--sm-line);padding-top:14px}
.sm-vorschlag-fuss>:first-child{margin-right:auto}
dialog.sm-vorschau{position:fixed;inset:0;margin:auto;width:min(760px,calc(100vw - 32px));height:fit-content;max-height:calc(100dvh - 32px);overflow:auto;box-sizing:border-box;padding:18px;border:1px solid var(--sm-line);border-radius:12px;background:var(--sm-bg);color:var(--sm-text)}
dialog.sm-vorschau[open]{display:flex;flex-direction:column;gap:12px}
dialog.sm-vorschau::backdrop{background:rgb(0 0 0/.45)}
.sm-vorschau h3{margin:0;font-size:15px;font-weight:600}
.sm-vorschau .eda-seg{align-self:flex-start}
.sm-vorschau .sm-frame{height:min(640px,60dvh);box-sizing:border-box}
.sm-modal{position:fixed;inset:0;z-index:50;background:rgb(0 0 0 / .45);display:flex;align-items:center;justify-content:center;padding:20px}
.sm-modal-box{background:var(--sm-bg);color:var(--sm-text);border-radius:12px;padding:18px;width:min(860px,100%);max-height:85vh;overflow:auto;display:flex;flex-direction:column;gap:12px}
.sm-media-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px}
.sm-media-item{display:flex;flex-direction:column;gap:4px;border:1px solid var(--sm-line);border-radius:var(--sm-r);padding:6px;background:var(--sm-bg);color:inherit;font:inherit;font-size:12px;cursor:pointer;text-align:left}
.sm-media-item:hover,.sm-media-item:focus-visible{border-color:var(--sm-brand)}
.sm-media-item img{width:100%;aspect-ratio:4/3;object-fit:contain;background:var(--sm-fill);border-radius:4px}
.sm-media-item span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
`;
