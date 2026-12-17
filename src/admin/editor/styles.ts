/** Zusätzliche Stile der Seite „E-Mails“ (Präfix sm-, Variablen aus ADMIN_CSS) */
export const EDITOR_CSS = `
.sm.sm-wide{max-width:1320px}
.sm-stack{display:flex;flex-direction:column;gap:12px}
.sm-link-btn{background:none;border:0;padding:0;color:var(--sm-brand);font:inherit;cursor:pointer;align-self:flex-start}
.sm-link-btn:hover{text-decoration:underline}
.sm-pm{display:grid;gap:10px}
.sm-pm-item{border:1px solid var(--sm-line);border-radius:10px;padding:10px 12px;display:grid;gap:10px}
.sm-pm-item .sm-link-btn{color:inherit;text-align:left}
.sm-pm-edit{display:grid;gap:12px;padding-top:6px;border-top:1px solid var(--sm-line)}
.sm-pm select,.sm-pm input[type=number]{min-height:36px}
.sm-field-label{font-weight:500;font-size:13px}
.sm-input--sm{min-height:30px;padding:3px 8px;font-size:13px;width:auto}
textarea.sm-input{resize:vertical;min-height:60px}
.sm-mail-list{list-style:none;margin:0;padding:0}
.sm-mail-list li{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:10px 0;border-top:1px solid var(--sm-line)}
.sm-mail-list li:first-child{border-top:0}
.sm-mail-main{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 320px}
.sm-mail-list .sm-btn .sm-badge{margin-left:4px;padding:1px 8px}
.sm-editor{display:grid;grid-template-columns:minmax(0,1fr) minmax(360px,520px);gap:16px;align-items:start}
.sm-editor-side{position:sticky;top:12px;max-height:calc(100vh - 24px);overflow:auto}
@media (max-width:1100px){.sm-editor{grid-template-columns:1fr}.sm-editor-side{position:static;max-height:none}}
.sm-blocks{display:flex;flex-direction:column;gap:4px}
.sm-block{background:var(--sm-bg);border:1px solid var(--sm-line);border-radius:var(--sm-r);padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.sm-block[data-locked]{background:var(--sm-elev);border-style:dashed}
.sm-block[data-invalid]{border-color:var(--sm-danger)}
.sm-block[data-over="before"]{box-shadow:0 -3px 0 var(--sm-brand)}
.sm-block[data-over="after"]{box-shadow:0 3px 0 var(--sm-brand)}
.sm-block-head{display:flex;gap:8px;align-items:center}
.sm-grip{cursor:grab;color:var(--sm-sub);font-size:16px;line-height:1;padding:2px 4px;user-select:none}
.sm-grip:active{cursor:grabbing}
.sm-icon-btn{min-width:30px;min-height:30px;padding:2px 8px;border:1px solid var(--sm-line);border-radius:6px;background:var(--sm-bg);color:var(--sm-text);font:inherit;font-size:13px;cursor:pointer}
.sm-icon-btn:hover:not(:disabled){background:var(--sm-fill)}
.sm-icon-btn:disabled{opacity:.35;cursor:not-allowed}
.sm-danger{color:var(--sm-danger)}
.sm-add{align-self:center;border:1px dashed transparent;background:none;color:var(--sm-sub);font:inherit;font-size:12px;padding:2px 10px;border-radius:999px;cursor:pointer;opacity:.6}
.sm-add:hover,.sm-add:focus-visible{opacity:1;border-color:var(--sm-line);color:var(--sm-brand)}
.sm-add-menu{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;padding:6px;border:1px dashed var(--sm-line);border-radius:var(--sm-r)}
.sm-cond{font-size:13px;flex-wrap:wrap}
.sm-cond select{flex:0 1 auto;max-width:100%;min-width:0}
.sm-err{color:var(--sm-danger);font-size:12px}
.sm-rt{border:1px solid var(--sm-line);border-radius:var(--sm-r);background:var(--sm-bg)}
.sm-rt[data-invalid]{border-color:var(--sm-danger)}
.sm-rt:focus-within{outline:2px solid color-mix(in srgb,var(--sm-brand) 45%,transparent);outline-offset:1px;border-color:var(--sm-brand)}
.sm-rt-bar{display:flex;gap:4px;padding:4px;border-bottom:1px solid var(--sm-line)}
.sm-rt-bar .sm-icon-btn{min-height:26px;border-color:transparent}
.sm-rt-area{min-height:44px;padding:8px 10px;outline:none;white-space:pre-wrap;overflow-wrap:anywhere}
.sm-rt-area a{color:var(--sm-brand);text-decoration:underline}
.sm-rt-link{padding:6px;border-top:1px solid var(--sm-line)}
.sm-ph{display:inline-block;padding:0 6px;margin:0 1px;border-radius:5px;background:color-mix(in srgb,var(--sm-brand) 13%,transparent);color:var(--sm-brand);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;line-height:1.6;white-space:nowrap}
.sm-ph-list{display:flex;flex-direction:column;gap:2px;max-height:340px;overflow:auto}
.sm-ph-item{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;border:0;background:none;padding:6px;border-radius:6px;font:inherit;color:inherit;cursor:pointer}
.sm-ph-item:hover,.sm-ph-item:focus-visible{background:var(--sm-fill)}
.sm-step{display:flex;gap:10px;align-items:flex-start}
.sm-step-n{flex:0 0 26px;height:26px;border-radius:13px;background:var(--sm-fill);display:flex;align-items:center;justify-content:center;font-weight:600;font-size:13px;margin-top:4px}
.sm-actions{position:sticky;bottom:0;z-index:2;box-shadow:0 -4px 14px rgb(0 0 0 / .06)}
.sm-preview{gap:10px}
.sm-inbox{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:var(--sm-r);background:var(--sm-fill);min-width:0}
.sm-inbox>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sm-frame{display:block;height:640px;border:1px solid var(--sm-line);border-radius:var(--sm-r);background:#fff;margin:0 auto;max-width:100%}
.sm-textver{margin:0;max-height:640px;overflow:auto;white-space:pre-wrap;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;background:var(--sm-fill);padding:12px;border-radius:var(--sm-r)}
.sm-details summary{cursor:pointer;font-weight:500}
.sm-details[open] summary{margin-bottom:8px}
.sm-version{grid-template-columns:150px 1fr !important}
.sm-version .sm-badge{margin-left:6px}
.sm-modal{position:fixed;inset:0;z-index:50;background:rgb(0 0 0 / .45);display:flex;align-items:center;justify-content:center;padding:20px}
.sm-modal-box{background:var(--sm-bg);color:var(--sm-text);border-radius:12px;padding:18px;width:min(860px,100%);max-height:85vh;overflow:auto;display:flex;flex-direction:column;gap:12px}
.sm-media-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px}
.sm-media-item{display:flex;flex-direction:column;gap:4px;border:1px solid var(--sm-line);border-radius:var(--sm-r);padding:6px;background:var(--sm-bg);color:inherit;font:inherit;font-size:12px;cursor:pointer;text-align:left}
.sm-media-item:hover,.sm-media-item:focus-visible{border-color:var(--sm-brand)}
.sm-media-item img{width:100%;aspect-ratio:4/3;object-fit:contain;background:var(--sm-fill);border-radius:4px}
.sm-media-item span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
`;
