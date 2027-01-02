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

/** @typedef {Window & {__bloomHandleBack?:()=>boolean, navigator?: Navigator & {userActivation?: {hasBeenActive?: boolean}}}} BackWindow */
/** @type {WeakMap<Window,()=>void>} */
const guards = new WeakMap();
/** @type {AddEventListenerOptions} */
const ACTIVATION_LISTENER_OPTS = { capture: true, passive: true };

/**
 * Keep one same-URL entry. Dispose before a confirmed browser exit.
 * @param {BackWindow} win
 * @param {()=>unknown} [handleBack] Defaults to the native bridge hook.
 */
export function pushHistoryGuard(win, handleBack = () => win.__bloomHandleBack?.()) {
  guards.get(win)?.();
  let activatedGuard = Boolean(win.navigator?.userActivation?.hasBeenActive);
  let lastArmMs = 0;
  let listeningActivation = false;

  const removeActivationListeners = () => {
    if (!listeningActivation) return;
    listeningActivation = false;
    win.removeEventListener?.('pointerdown', ensureActivatedGuard, ACTIVATION_LISTENER_OPTS);
    win.removeEventListener?.('keydown', ensureActivatedGuard, ACTIVATION_LISTENER_OPTS);
  };

  const ensureActivatedGuard = () => {
    if (activatedGuard) {
      removeActivationListeners();
      return;
    }
    if (
      win.history.state?.bloomBackGuard &&
      Date.now() - lastArmMs >= 200 &&
      (win.history.length ?? 0) < 40
    ) {
      activatedGuard = true;
      lastArmMs = Date.now();
      win.history.replaceState?.({ ...win.history.state, bloomBackGuard: false, bloomUserActivated: false }, '');
      win.history.pushState({ ...win.history.state, bloomBackGuard: true, bloomUserActivated: true }, '');
      removeActivationListeners();
    }
  };

  const attachActivationListeners = () => {
    if (activatedGuard || listeningActivation) return;
    listeningActivation = true;
    win.addEventListener?.('pointerdown', ensureActivatedGuard, ACTIVATION_LISTENER_OPTS);
    win.addEventListener?.('keydown', ensureActivatedGuard, ACTIVATION_LISTENER_OPTS);
  };

  const arm = () => {
    if (!win.history.state?.bloomBackGuard) {
      win.history.pushState(
        {
          ...win.history.state,
          bloomBackGuard: true,
          bloomUserActivated: Boolean(win.navigator?.userActivation?.hasBeenActive)
        },
        ''
      );
      activatedGuard = Boolean(win.history.state?.bloomUserActivated);
    }
  };

  const onPop = () => {
    activatedGuard = Boolean(win.navigator?.userActivation?.hasBeenActive);
    arm();
    if (!activatedGuard) attachActivationListeners();
    handleBack();
  };

  const dispose = () => {
    win.removeEventListener?.('popstate', onPop);
    removeActivationListeners();
    if (guards.get(win) === dispose) guards.delete(win);
  };

  arm();
  if (!activatedGuard) attachActivationListeners();
  win.addEventListener?.('popstate', onPop);
  guards.set(win, dispose);
  return dispose;
}
