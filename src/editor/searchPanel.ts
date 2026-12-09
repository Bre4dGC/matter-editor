import {
  SearchQuery,
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  search,
  setSearchQuery,
} from '@codemirror/search';
import type { Extension } from '@codemirror/state';
import type { EditorView, Panel } from '@codemirror/view';

/**
 * Custom Material 3 Expressive Search & Replace panel built on top of @codemirror/search.
 */
export function createMatterSearchPanelExtension(): Extension {
  return search({
    top: true,
    createPanel: (view) => new MatterSearchPanel(view),
  });
}

class MatterSearchPanel implements Panel {
  readonly dom: HTMLElement;
  readonly top = true;
  private readonly view: EditorView;
  private readonly searchInput: HTMLInputElement;
  private readonly replaceInput: HTMLInputElement;
  private readonly replaceRow: HTMLElement;
  private readonly countLabel: HTMLSpanElement;
  private readonly caseBtn: HTMLButtonElement;
  private readonly wordBtn: HTMLButtonElement;
  private readonly regexBtn: HTMLButtonElement;
  private showReplace = false;

  constructor(view: EditorView) {
    this.view = view;

    const root = document.createElement('div');
    root.className = 'matter-search-panel';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Find and Replace');
    root.style.cssText = [
      'display:flex',
      'flex-direction:column',
      'gap:8px',
      'margin:8px 14px 4px',
      'padding:10px 14px',
      'border-radius:var(--md-sys-shape-corner-large-increased)',
      'border:1px solid var(--md-sys-color-outline-variant)',
      'background:var(--md-sys-color-surface-container)',
      'color:var(--md-sys-color-on-surface)',
      'font-family:var(--md-sys-typescale-ui-font)',
      'font-size:0.96rem',
    ].join(';');

    const findRow = document.createElement('div');
    findRow.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;';

    const toggleReplaceBtn = makeIconBtn('Toggle Replace', '⇄', () => {
      this.showReplace = !this.showReplace;
      this.replaceRow.style.display = this.showReplace ? 'flex' : 'none';
      toggleReplaceBtn.setAttribute('aria-expanded', String(this.showReplace));
    });
    toggleReplaceBtn.setAttribute('aria-expanded', 'false');

    this.searchInput = document.createElement('input');
    this.searchInput.type = 'text';
    this.searchInput.placeholder = 'Find in file...';
    this.searchInput.setAttribute('aria-label', 'Find');
    this.searchInput.setAttribute('main-field', 'true');
    this.searchInput.style.cssText = inputStyle();

    const filterGroup = document.createElement('div');
    filterGroup.className = 'm3-connected-group';

    this.caseBtn = makeToggleBtn('Match Case', 'Aa', () => this.commitQuery());
    this.wordBtn = makeToggleBtn('Whole Word', 'ab', () => this.commitQuery());
    this.regexBtn = makeToggleBtn('Use Regular Expression', '.*', () => this.commitQuery());
    filterGroup.append(this.caseBtn, this.wordBtn, this.regexBtn);

    this.countLabel = document.createElement('span');
    this.countLabel.style.cssText =
      'min-width:5.7rem;text-align:center;font-variant-numeric:tabular-nums;color:var(--md-sys-color-on-surface-variant);font-size:0.885rem;font-weight:500;';

    const prevBtn = makeIconBtn('Previous Match (Shift+Enter)', '↑', () => {
      findPrevious(this.view);
      this.updateMatchCount();
    });
    const nextBtn = makeIconBtn('Next Match (Enter)', '↓', () => {
      findNext(this.view);
      this.updateMatchCount();
    });
    const closeBtn = makeIconBtn('Close (Escape)', '✕', () => {
      closeSearchPanel(this.view);
      this.view.focus();
    });

    findRow.append(
      toggleReplaceBtn,
      this.searchInput,
      filterGroup,
      this.countLabel,
      prevBtn,
      nextBtn,
      closeBtn,
    );

    this.replaceRow = document.createElement('div');
    this.replaceRow.style.cssText = 'display:none;align-items:center;gap:6px;padding-left:2.6rem;';

    this.replaceInput = document.createElement('input');
    this.replaceInput.type = 'text';
    this.replaceInput.placeholder = 'Replace with...';
    this.replaceInput.setAttribute('aria-label', 'Replace');
    this.replaceInput.style.cssText = inputStyle();

    const replaceOneBtn = makeActionBtn('Replace', () => {
      this.commitQuery();
      replaceNext(this.view);
      this.updateMatchCount();
    });
    const replaceAllBtn = makeActionBtn('Replace All', () => {
      this.commitQuery();
      replaceAll(this.view);
      this.updateMatchCount();
    });

    this.replaceRow.append(this.replaceInput, replaceOneBtn, replaceAllBtn);
    root.append(findRow, this.replaceRow);

    this.searchInput.addEventListener('input', () => this.commitQuery());
    this.replaceInput.addEventListener('input', () => this.commitQuery());

    this.searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) {
          findPrevious(this.view);
        } else {
          findNext(this.view);
        }
        this.updateMatchCount();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeSearchPanel(this.view);
        this.view.focus();
      }
    });

    this.replaceInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.commitQuery();
        replaceNext(this.view);
        this.updateMatchCount();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeSearchPanel(this.view);
        this.view.focus();
      }
    });

    this.dom = root;
    this.syncFromState();
  }

  openReplace(): void {
    this.showReplace = true;
    this.replaceRow.style.display = 'flex';
  }

  mount(): void {
    this.searchInput.focus();
    this.searchInput.select();
    this.updateMatchCount();
  }

  update(): void {
    this.syncFromState();
    this.updateMatchCount();
  }

  private syncFromState(): void {
    const query = getSearchQuery(this.view.state);
    if (this.searchInput.value !== query.search) {
      this.searchInput.value = query.search;
    }
    if (this.replaceInput.value !== query.replace) {
      this.replaceInput.value = query.replace;
    }
    setToggleActive(this.caseBtn, query.caseSensitive);
    setToggleActive(this.wordBtn, query.wholeWord);
    setToggleActive(this.regexBtn, query.regexp);
  }

  private commitQuery(): void {
    const query = new SearchQuery({
      search: this.searchInput.value,
      replace: this.replaceInput.value,
      caseSensitive: this.caseBtn.dataset.active === 'true',
      wholeWord: this.wordBtn.dataset.active === 'true',
      regexp: this.regexBtn.dataset.active === 'true',
    });
    this.view.dispatch({ effects: setSearchQuery.of(query) });
    this.updateMatchCount();
  }

  private updateMatchCount(): void {
    const query = getSearchQuery(this.view.state);
    if (!query.search) {
      this.countLabel.textContent = '0 results';
      return;
    }
    if (!query.valid) {
      this.countLabel.textContent = 'Invalid regex';
      return;
    }
    const cursor = query.getCursor(this.view.state.doc);
    let total = 0;
    let current = 0;
    const sel = this.view.state.selection.main;
    let step = cursor.next();
    while (!step.done) {
      total++;
      if (step.value.from === sel.from && step.value.to === sel.to) {
        current = total;
      }
      if (total >= 999) break;
      step = cursor.next();
    }
    const suffix = total >= 999 ? '+' : '';
    this.countLabel.textContent =
      total === 0 ? 'No results' : current > 0 ? `${current} of ${total}${suffix}` : `${total}${suffix} found`;
  }
}

function inputStyle(): string {
  return [
    'height:2.3rem',
    'width:17.7rem',
    'padding:0 1rem',
    'border-radius:var(--md-sys-shape-corner-full)',
    'border:1px solid var(--md-sys-color-outline-variant)',
    'background:var(--md-sys-color-surface)',
    'color:var(--md-sys-color-on-surface)',
    'font-size:0.96rem',
    'outline:none',
  ].join(';');
}

function makeIconBtn(title: string, label: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.title = title;
  btn.setAttribute('aria-label', title);
  btn.textContent = label;
  btn.className = 'm3-morph-pill';
  btn.style.cssText = [
    'height:2.15rem',
    'min-width:2.15rem',
    'padding:0 0.54rem',
    'border:1px solid transparent',
    'background:var(--md-sys-color-surface-container-high)',
    'color:var(--md-sys-color-on-surface-variant)',
    'cursor:pointer',
    'font-size:0.925rem',
  ].join(';');
  btn.addEventListener('click', onClick);
  return btn;
}

function makeToggleBtn(title: string, label: string, onToggle: () => void): HTMLButtonElement {
  const btn = makeIconBtn(title, label, () => {
    const next = btn.dataset.active !== 'true';
    setToggleActive(btn, next);
    onToggle();
  });
  btn.className = 'm3-connected-btn';
  btn.dataset.active = 'false';
  btn.style.fontFamily = 'var(--md-sys-typescale-code-font)';
  return btn;
}

function setToggleActive(btn: HTMLButtonElement, active: boolean): void {
  btn.dataset.active = String(active);
  btn.setAttribute('aria-pressed', String(active));
  btn.style.background = active
    ? 'var(--md-sys-color-secondary-container)'
    : 'var(--md-sys-color-surface-container-high)';
  btn.style.color = active
    ? 'var(--md-sys-color-on-secondary-container)'
    : 'var(--md-sys-color-on-surface-variant)';
  btn.style.fontWeight = active ? '600' : '500';
}

function makeActionBtn(label: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = label;
  btn.className = 'm3-morph-pill';
  btn.style.cssText = [
    'height:2.15rem',
    'padding:0 0.92rem',
    'border:none',
    'background:var(--md-sys-color-secondary-container)',
    'color:var(--md-sys-color-on-secondary-container)',
    'cursor:pointer',
    'font-size:0.925rem',
    'font-weight:600',
  ].join(';');
  btn.addEventListener('click', onClick);
  return btn;
}
