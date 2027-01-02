/**
 * Notifications card stylesheet, scoped under the `dsh-notif-` prefix so no
 * selector collides with app chrome. Only theme tokens listed by the running
 * DSH Theme service are referenced (`--dsw-alias-*`); nothing here redefines
 * a token. A renamed token would degrade appearance, not break rendering.
 * Injected as a tagged <style> tag by the client entry and removed with it.
 */
export const NOTIFICATIONS_CSS = `
/* Card chrome (mirrors the built-in plugin cards). */
.dsh-notif-card {
  list-style: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2);
}

.dsh-notif-card-header {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* Name over description: the description is what tells two plugins apart. */
.dsh-notif-name { font-size: 15px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.dsh-notif-description { font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }

.dsh-notif-card-body { border-top: 1px solid var(--dsw-alias-border-l2); margin: 0 16px; padding-bottom: 8px; }

/* Controls below the master switch dim while it is off. */
.dsh-notif-controls.dimmed { opacity: 0.55; }
.dsh-notif-controls { border-top: 1px solid var(--dsw-alias-border-l2); }

.dsh-notif-field { display: flex; align-items: center; gap: 12px; padding: 12px 0; min-width: 0; }
.dsh-notif-option { display: flex; align-items: center; gap: 12px; padding: 12px 0; min-width: 0; border-top: 1px solid var(--dsw-alias-border-l2); }
.dsh-notif-field-label { font-size: 13px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dsh-notif-field input[type='range'] { flex: 1; max-width: 240px; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }
.dsh-notif-field input[type='range']:disabled { cursor: not-allowed; }
.dsh-notif-volume-value { font-size: 12px; color: var(--dsw-alias-label-secondary); width: 36px; text-align: right; }

/* Switch (pill toggle) built on DSH tokens. */
.dsh-notif-switch { position: relative; display: inline-block; flex: none; width: 36px; height: 20px; cursor: pointer; }
.dsh-notif-switch.disabled { cursor: not-allowed; }
.dsh-notif-switch input { position: absolute; opacity: 0; width: 100%; height: 100%; margin: 0; cursor: inherit; }
.dsh-notif-track {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: var(--dsw-alias-border-l2);
  transition: background 0.16s;
  pointer-events: none;
}
.dsh-notif-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--dsw-alias-label-primary);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
  transition: transform 0.16s;
}
.dsh-notif-switch input:checked + .dsh-notif-track { background: var(--dsw-alias-brand-primary); }
.dsh-notif-switch input:checked + .dsh-notif-track .dsh-notif-thumb {
  transform: translateX(16px);
  /* brand-primary is near-white in the dark theme, so the knob flips to the
     base surface colour to stay visible; in light themes the inverse holds. */
  background: var(--dsw-alias-bg-base);
}
.dsh-notif-switch input:focus-visible + .dsh-notif-track { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }

.dsh-notif-row { display: flex; align-items: center; gap: 12px; padding: 12px 0; min-width: 0; }
.dsh-notif-field + .dsh-notif-row, .dsh-notif-row + .dsh-notif-row { border-top: 1px solid var(--dsw-alias-border-l2); }

.dsh-notif-row-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dsh-notif-row-name { font-size: 13px; font-weight: 500; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.dsh-notif-row-desc { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }

.dsh-notif-sound-select {
  flex: none;
  width: 170px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
}
.dsh-notif-sound-select:focus-visible { outline: none; border-color: var(--dsw-alias-brand-primary); }
.dsh-notif-sound-select:disabled { opacity: 0.45; cursor: not-allowed; }

.dsh-notif-test-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  transition: background 0.16s, color 0.16s;
}
.dsh-notif-test-btn:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); }
.dsh-notif-test-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-notif-test-btn:disabled { opacity: 0.45; cursor: not-allowed; }

/* Disabled (muted) row: dimmed text, non-interactive controls. */
.dsh-notif-row.off .dsh-notif-row-name, .dsh-notif-row.off .dsh-notif-row-desc { color: var(--dsw-alias-label-secondary); }

/* Card footer: version line and save feedback. */
.dsh-notif-tab-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 2px 0; flex-wrap: wrap; }
.dsh-notif-version { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.dsh-notif-save-status { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.dsh-notif-save-error { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
`
