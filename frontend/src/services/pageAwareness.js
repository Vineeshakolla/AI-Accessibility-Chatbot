const SENSITIVE_FIELD_RE = /(password|api[_-]?key|secret|token|pin|cvv)/i;

function isElementVisible(el) {
  if (!el) return false;
  if (el.closest('[aria-hidden="true"]') || el.hidden) return false;
  if (typeof window !== 'undefined' && window.getComputedStyle) {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

function getAccessibleLabel(el) {
  if (!el) return '';
  const ariaLabel = el.getAttribute('aria-label');
  if (ariaLabel) return ariaLabel.trim();
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy && typeof document !== 'undefined') {
    const refEl = document.getElementById(labelledBy);
    if (refEl?.textContent) return refEl.textContent.trim();
  }
  if (el.id && typeof document !== 'undefined') {
    const labelEl = document.querySelector(`label[for="${CSS.escape ? CSS.escape(el.id) : el.id}"]`);
    if (labelEl?.textContent) return labelEl.textContent.trim();
  }
  return (el.textContent || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim();
}

/**
 * Inspect semantic HTML inside #main-content (excluding GlobalAudioNavBar and sensitive fields)
 * and combine with registered page metadata.
 */
export function buildPageSnapshot(route, registeredMeta = {}) {
  const mainEl = typeof document !== 'undefined' ? document.getElementById('main-content') : null;

  const headings = [];
  const buttons = [];
  const inputs = [];
  const sections = [];

  if (mainEl) {
    // Headings
    mainEl.querySelectorAll('h1, h2, h3').forEach((h) => {
      if (!isElementVisible(h) || h.closest('[aria-label="Global Audio Navigation"]')) return;
      const text = h.textContent?.replace(/\s+/g, ' ').trim();
      if (text) headings.push(text);
    });

    // Buttons (excluding global audio nav controls)
    mainEl.querySelectorAll('button, a[role="button"]').forEach((btn) => {
      if (!isElementVisible(btn) || btn.closest('[aria-label="Global Audio Navigation"]')) return;
      const label = getAccessibleLabel(btn);
      if (!label) return;
      buttons.push({
        label,
        disabled: Boolean(btn.disabled || btn.getAttribute('aria-disabled') === 'true'),
      });
    });

    // Inputs & selects (never read sensitive/password/API-key values)
    mainEl.querySelectorAll('input, select, textarea').forEach((inp) => {
      if (!isElementVisible(inp) || inp.closest('[aria-label="Global Audio Navigation"]')) return;
      const type = (inp.getAttribute('type') || '').toLowerCase();
      const name = inp.getAttribute('name') || inp.id || '';
      if (type === 'password' || type === 'hidden' || SENSITIVE_FIELD_RE.test(name)) return;
      const label = getAccessibleLabel(inp) || name || 'Input field';
      inputs.push({ label, disabled: Boolean(inp.disabled) });
    });

    // Logical sections inside #main-content
    const sectionEls = mainEl.querySelectorAll('section, article');
    sectionEls.forEach((sec, idx) => {
      if (!isElementVisible(sec) || sec.closest('[aria-label="Global Audio Navigation"]')) return;
      const headingEl = sec.querySelector('h1, h2, h3');
      const heading = headingEl?.textContent?.replace(/\s+/g, ' ').trim() || `Section ${idx + 1}`;
      const clone = sec.cloneNode(true);
      clone.querySelectorAll('script, style, svg, [aria-hidden="true"], input[type="password"]').forEach((n) => n.remove());
      const rawText = (clone.textContent || '').replace(/\s+/g, ' ').trim();
      if (rawText) {
        sections.push({
          id: sec.id || `vm-section-${idx}`,
          heading,
          text: rawText,
          element: sec,
        });
      }
    });
  }

  // Fallback section if page has no <section>/<article> elements
  if (sections.length === 0 && mainEl) {
    const h1 = headings[0] || registeredMeta.pageName || 'Page Content';
    const text = (mainEl.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) {
      sections.push({ id: 'vm-section-0', heading: h1, text, element: mainEl });
    }
  }

  const pageName = registeredMeta.pageName || headings[0] || 'VisionMate';
  const purpose = registeredMeta.purpose || '';
  const stateSummary = registeredMeta.stateSummary || '';
  const availableActions =
    registeredMeta.availableActions && registeredMeta.availableActions.length > 0
      ? registeredMeta.availableActions
      : buttons.filter((b) => !b.disabled).map((b) => b.label).slice(0, 8);

  return {
    route,
    pageName,
    purpose,
    stateSummary,
    resultsText: registeredMeta.resultsText || '',
    errorText: registeredMeta.errorText || '',
    suggestedCommand: registeredMeta.suggestedCommand || 'Say Read the page or Help.',
    headings,
    buttons,
    inputs,
    sections,
    availableActions,
  };
}
