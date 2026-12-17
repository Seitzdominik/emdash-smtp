/**
 * Stile der Admin-Seite. Nutzt die Kumo-Variablen des EmDash-Admins (hell/dunkel) mit neutralen Rückfallwerten,
 * wie emdash-firmendaten. Alle Klassen tragen das Präfix „sm-“.
 */
export const ADMIN_CSS = `
.sm{--sm-bg:var(--color-kumo-base,#fff);--sm-elev:var(--color-kumo-elevated,#fafafa);--sm-line:var(--color-kumo-line,#e5e5e5);
--sm-text:var(--text-color-kumo-default,#171717);--sm-sub:var(--text-color-kumo-subtle,#6b6b6b);--sm-brand:var(--color-kumo-brand,#2563eb);
--sm-danger:var(--text-color-kumo-danger,#dc2626);--sm-warn:var(--color-kumo-warning,#d97706);--sm-ok:var(--color-kumo-success,#16a34a);
--sm-fill:var(--color-kumo-fill,#f4f4f5);--sm-r:8px;
color:var(--sm-text);font-size:14px;line-height:1.45;max-width:880px;display:flex;flex-direction:column;gap:16px}
.sm *{box-sizing:border-box}
.sm h2{font-size:22px;font-weight:700;margin:0;letter-spacing:-.01em}
.sm h3{font-size:15px;font-weight:600;margin:0}
.sm p{margin:0}
.sm code,.sm-mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px}
.sm-head{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
.sm-sub{color:var(--sm-sub);font-size:13px}
.sm-card{background:var(--sm-bg);border:1px solid var(--sm-line);border-radius:var(--sm-r);padding:18px;display:flex;flex-direction:column;gap:14px}
.sm-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.sm-between{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.sm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px 16px}
.sm-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.sm-field label{font-weight:500;font-size:13px}
.sm-field small{color:var(--sm-sub);font-size:12px}
.sm-field small.sm-err{color:var(--sm-danger)}
.sm-input{width:100%;min-height:36px;padding:6px 10px;border:1px solid var(--sm-line);border-radius:var(--sm-r);background:var(--sm-bg);color:var(--sm-text);font:inherit}
.sm-input:focus{outline:2px solid color-mix(in srgb,var(--sm-brand) 45%,transparent);outline-offset:1px;border-color:var(--sm-brand)}
.sm-input[aria-invalid="true"]{border-color:var(--sm-danger)}
.sm-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;padding:6px 14px;border-radius:var(--sm-r);border:1px solid var(--sm-line);
background:var(--sm-bg);color:var(--sm-text);font:inherit;font-weight:500;cursor:pointer;white-space:nowrap}
.sm-btn:hover:not(:disabled){background:var(--sm-fill)}
.sm-btn:disabled{opacity:.45;cursor:not-allowed}
.sm-btn--primary{background:var(--sm-brand);border-color:var(--sm-brand);color:#fff}
.sm-btn--primary:hover:not(:disabled){background:var(--sm-brand);filter:brightness(1.08)}
.sm-btn--danger{color:var(--sm-danger)}
.sm-btn--sm{min-height:30px;padding:3px 10px;font-size:13px}
.sm-btn--chip{min-height:30px;padding:3px 12px;font-size:13px;border-radius:999px}
.sm-btn--chip[aria-pressed="true"]{border-color:var(--sm-brand);color:var(--sm-brand);background:color-mix(in srgb,var(--sm-brand) 9%,transparent)}
.sm-badge{display:inline-flex;align-items:center;gap:6px;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600;background:var(--sm-fill);color:var(--sm-sub)}
.sm-badge::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.sm-badge--ok{color:var(--sm-ok);background:color-mix(in srgb,var(--sm-ok) 12%,transparent)}
.sm-badge--warn{color:var(--sm-warn);background:color-mix(in srgb,var(--sm-warn) 12%,transparent)}
.sm-badge--error{color:var(--sm-danger);background:color-mix(in srgb,var(--sm-danger) 12%,transparent)}
.sm-table-wrap{overflow-x:auto}
.sm-table{width:100%;border-collapse:collapse;font-size:14px}
.sm-table th{text-align:left;font-weight:600;color:var(--sm-sub);font-size:12px;padding:6px 10px;border-bottom:1px solid var(--sm-line)}
.sm-table td{padding:8px 10px;border-bottom:1px solid var(--sm-line);vertical-align:top}
.sm-badge--info{color:var(--sm-brand);background:color-mix(in srgb,var(--sm-brand) 12%,transparent)}
.sm-notice{padding:10px 12px;border-radius:var(--sm-r);background:var(--sm-fill);font-size:13px;display:flex;flex-direction:column;gap:4px}
.sm-notice--ok{background:color-mix(in srgb,var(--sm-ok) 11%,transparent)}
.sm-notice--warn{background:color-mix(in srgb,var(--sm-warn) 13%,transparent)}
.sm-notice--error{background:color-mix(in srgb,var(--sm-danger) 11%,transparent)}
.sm-notice a{color:inherit;font-weight:600}
.sm-dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;margin:0;font-size:13px}
.sm-dl dt{color:var(--sm-sub)}
.sm-dl dd{margin:0;min-width:0;overflow-wrap:anywhere}
.sm-log{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.sm-log li{display:grid;grid-template-columns:140px 1fr;gap:12px;padding:8px 0;border-top:1px solid var(--sm-line);font-size:13px}
.sm-log li:first-child{border-top:0}
.sm-log time{color:var(--sm-sub)}
@media (max-width:640px){.sm-log li{grid-template-columns:1fr;gap:2px}}
`;
