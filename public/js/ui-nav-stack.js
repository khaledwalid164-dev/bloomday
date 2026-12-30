// @ts-check
/** @typedef {{scrollY:number, query:string}} SpaceView */
/** @typedef {{activeTab?:string, tab?:string, spaceSection?:string, overlayOpen?:boolean, hasOverlay?:boolean, modalOpen?:boolean, sheetOpen?:boolean, drawerOpen?:boolean, keyboardOpen?:boolean}} NavState */
/** @typedef {'overlay'|'space-overview'|'today'|'exit-confirm'} BackAction */

/** @type {SpaceView|null} */
let savedView = null;

/** @param {SpaceView} view */
export function saveSpaceViewState({ scrollY, query }) {
  savedView = {
    scrollY: Number.isFinite(scrollY) ? Math.max(0, scrollY) : 0,
    query: typeof query === 'string' ? query : ''
  };
}

export function consumeSpaceViewState() {
  const view = savedView;
  savedView = null;
  return view;
}

/** @param {{uiMode?:string}|null} settings */
export function getUiMode(settings) {
  return settings?.uiMode === 'classic' ? 'classic' : 'studio';
}

/** @param {{uiMode?:string}} settings @param {string} mode */
export function setUiMode(settings, mode) {
  settings.uiMode = mode === 'classic' ? 'classic' : 'studio';
  return getUiMode(settings);
}

/**
 * Read live UI state on every press. Callers own rendering and exit confirmation.
 * @param {{getState:()=>NavState, onCloseTopOverlay:()=>void,
 * onExitSpaceSub:(view:SpaceView|null)=>void, onSwitchTab:(tab:'today')=>void,
 * onConfirmExit:()=>void}} callbacks
 */
export function createNavStack(callbacks) {
  /** @returns {BackAction} */
  function handleBack() {
    const s = callbacks.getState();
    const tab = s.activeTab ?? s.tab ?? 'today';
    if (s.overlayOpen || s.hasOverlay || s.modalOpen || s.sheetOpen || s.drawerOpen || s.keyboardOpen) {
      callbacks.onCloseTopOverlay();
      return 'overlay';
    }
    if (tab === 'space' && (s.spaceSection ?? 'overview') !== 'overview') {
      callbacks.onExitSpaceSub(consumeSpaceViewState());
      return 'space-overview';
    }
    if (tab !== 'today') {
      callbacks.onSwitchTab('today');
      return 'today';
    }
    callbacks.onConfirmExit();
    return 'exit-confirm';
  }
  return { handleBack };
}

/** @typedef {Window & {__bloomHandleBack?:()=>boolean}} BackWindow */
/** @type {WeakMap<Window,()=>void>} */
const guards = new WeakMap();

/**
 * Keep one same-URL entry. Dispose before a confirmed browser exit.
 * @param {BackWindow} win
 * @param {()=>unknown} [handleBack] Defaults to the native bridge hook.
 */
export function pushHistoryGuard(win, handleBack = () => win.__bloomHandleBack?.()) {
  guards.get(win)?.();
  const arm = () => {
    if (!win.history.state?.bloomBackGuard) {
      win.history.pushState({ ...win.history.state, bloomBackGuard: true }, '');
    }
  };
  const onPop = () => {
    arm();
    handleBack();
  };
  const dispose = () => {
    win.removeEventListener('popstate', onPop);
    if (guards.get(win) === dispose) guards.delete(win);
  };
  arm();
  win.addEventListener('popstate', onPop);
  guards.set(win, dispose);
  return dispose;
}
