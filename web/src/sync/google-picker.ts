export const GAPI_SRC = "https://apis.google.com/js/api.js";

export type PickedDriveItem = {
  readonly id: string;
  readonly name: string;
};

type PickerDoc = { id?: string; name?: string };
type PickerCallbackData = { action?: string; docs?: PickerDoc[] };

type DocsViewInstance = {
  setIncludeFolders: (include: boolean) => DocsViewInstance;
  setSelectFolderEnabled: (enabled: boolean) => DocsViewInstance;
  setOwnedByMe?: (owned: boolean) => DocsViewInstance;
  setLabel?: (label: string) => DocsViewInstance;
  setMimeTypes: (mimes: string) => DocsViewInstance;
  setQuery: (query: string) => DocsViewInstance;
  setMode?: (mode: string) => DocsViewInstance;
};

type PickerBuilderInstance = {
  setLocale: (locale: string) => PickerBuilderInstance;
  setTitle: (title: string) => PickerBuilderInstance;
  setAppId: (appId: string) => PickerBuilderInstance;
  setOAuthToken: (token: string) => PickerBuilderInstance;
  setDeveloperKey: (key: string) => PickerBuilderInstance;
  addView: (view: DocsViewInstance) => PickerBuilderInstance;
  setCallback: (cb: (data: PickerCallbackData) => void) => PickerBuilderInstance;
  build: () => { setVisible: (visible: boolean) => void };
};

type GooglePickerGlobal = {
  Action: { PICKED: string; CANCEL: string };
  ViewId: { FOLDERS: string; DOCS: string };
  DocsViewMode?: { LIST: string };
  DocsView: new (viewId?: string) => DocsViewInstance;
  PickerBuilder: new () => PickerBuilderInstance;
};

type GapiGlobal = {
  load: (
    module: string,
    options: { callback: () => void; onerror?: () => void; timeout?: number; ontimeout?: () => void },
  ) => void;
};

function pickerGlobal(): GooglePickerGlobal | null {
  const win = window as unknown as { google?: { picker?: GooglePickerGlobal } };
  return win.google?.picker ?? null;
}

function gapiGlobal(): GapiGlobal | null {
  const win = window as unknown as { gapi?: GapiGlobal };
  return win.gapi ?? null;
}

export function appIdFromClientId(clientId: string): string {
  const dash = clientId.indexOf("-");
  return dash > 0 ? clientId.slice(0, dash) : clientId;
}

let pickerLoadPromise: Promise<GooglePickerGlobal> | null = null;
const PICKER_LOAD_TIMEOUT_MS = 15_000;

export function loadGooglePicker(): Promise<GooglePickerGlobal> {
  const existing = pickerGlobal();
  if (existing) {
    return Promise.resolve(existing);
  }
  if (pickerLoadPromise) {
    return pickerLoadPromise;
  }
  const loadModule = () =>
    new Promise<GooglePickerGlobal>((resolve, reject) => {
      const gapi = gapiGlobal();
      if (!gapi) {
        reject(new Error("gapi_unavailable"));
        return;
      }
      gapi.load("picker", {
        callback: () => {
          const loaded = pickerGlobal();
          if (loaded) {
            resolve(loaded);
          } else {
            reject(new Error("picker_unavailable"));
          }
        },
        onerror: () => reject(new Error("picker_load_failed")),
        timeout: PICKER_LOAD_TIMEOUT_MS,
        ontimeout: () => reject(new Error("picker_load_timeout")),
      });
    });

  if (gapiGlobal()) {
    pickerLoadPromise = loadModule().catch((error) => {
      pickerLoadPromise = null;
      throw error;
    });
    return pickerLoadPromise;
  }

  pickerLoadPromise = new Promise<GooglePickerGlobal>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cleanup = () => {};
    const settleOk = (value: GooglePickerGlobal) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      cleanup();
      resolve(value);
    };
    const settleErr = (error: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      cleanup();
      pickerLoadPromise = null;
      reject(error);
    };
    timer = setTimeout(() => {
      if (gapiGlobal()) {
        void loadModule().then(settleOk, (err) => settleErr(err instanceof Error ? err : new Error(String(err))));
      } else {
        settleErr(new Error("gapi_script_timeout"));
      }
    }, PICKER_LOAD_TIMEOUT_MS);

    const existingScript = document.querySelector<HTMLScriptElement>(`script[src="${GAPI_SRC}"]`);
    const onLoad = () => {
      void loadModule().then(settleOk, (err) => settleErr(err instanceof Error ? err : new Error(String(err))));
    };
    if (existingScript) {
      if (existingScript.dataset.failed === "1") {
        settleErr(new Error("gapi_script_failed"));
        return;
      }
      if (existingScript.dataset.loaded === "1") {
        onLoad();
        return;
      }
      const onFoundLoad = () => {
        existingScript.dataset.loaded = "1";
        onLoad();
      };
      const onFoundError = () => {
        existingScript.dataset.failed = "1";
        settleErr(new Error("gapi_script_failed"));
      };
      existingScript.addEventListener("load", onFoundLoad, { once: true });
      existingScript.addEventListener("error", onFoundError, { once: true });
      cleanup = () => {
        existingScript.removeEventListener("load", onFoundLoad);
        existingScript.removeEventListener("error", onFoundError);
      };
      return;
    }
    const script = document.createElement("script");
    script.src = GAPI_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.loaded = "1";
      onLoad();
    };
    script.onerror = () => {
      script.dataset.failed = "1";
      settleErr(new Error("gapi_script_failed"));
    };
    cleanup = () => {
      script.onload = null;
      script.onerror = null;
    };
    document.head.appendChild(script);
  });
  return pickerLoadPromise;
}

/** Öffnet den Google-Drive-Dialog zur freien Auswahl eines Zielordners (für den Admin). */
export async function pickDriveFolder(options: {
  accessToken: string;
  clientId: string;
  developerKey: string;
}): Promise<PickedDriveItem | null> {
  const picker = await loadGooglePicker();
  return new Promise((resolve, reject) => {
    try {
      const folderView = new picker.DocsView(picker.ViewId.FOLDERS)
        .setIncludeFolders(true)
        .setSelectFolderEnabled(true)
        .setMimeTypes("application/vnd.google-apps.folder");
      if (picker.DocsViewMode?.LIST && folderView.setMode) {
        folderView.setMode(picker.DocsViewMode.LIST);
      }
      const built = new picker.PickerBuilder()
        .setLocale("de")
        .setTitle("Zielordner für califit-gruppe.jsonl wählen")
        .setAppId(appIdFromClientId(options.clientId))
        .setOAuthToken(options.accessToken)
        .setDeveloperKey(options.developerKey)
        .addView(folderView)
        .setCallback((data) => {
          if (data.action === picker.Action.PICKED) {
            const doc = data.docs?.[0];
            if (doc?.id) {
              resolve({ id: doc.id, name: doc.name ?? "CaliFit" });
              return;
            }
            resolve(null);
          } else if (data.action === picker.Action.CANCEL) {
            resolve(null);
          }
        })
        .build();
      built.setVisible(true);
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

/** Öffnet den Google-Drive-Dialog zum einmaligen Auswählen der geteilten Datei `califit-gruppe.jsonl`. */
export async function pickDriveGroupFile(options: {
  accessToken: string;
  clientId: string;
  developerKey: string;
}): Promise<PickedDriveItem | null> {
  const picker = await loadGooglePicker();
  return new Promise((resolve, reject) => {
    try {
      const sharedView = new picker.DocsView(picker.ViewId.DOCS).setIncludeFolders(true);
      sharedView.setOwnedByMe?.(false);
      sharedView.setLabel?.("Für mich freigegeben");

      const myDriveView = new picker.DocsView(picker.ViewId.DOCS).setIncludeFolders(true);
      myDriveView.setOwnedByMe?.(true);
      myDriveView.setLabel?.("Meine Ablage");

      if (picker.DocsViewMode?.LIST) {
        sharedView.setMode?.(picker.DocsViewMode.LIST);
        myDriveView.setMode?.(picker.DocsViewMode.LIST);
      }
      const built = new picker.PickerBuilder()
        .setLocale("de")
        .setTitle("califit-gruppe.jsonl wählen")
        .setAppId(appIdFromClientId(options.clientId))
        .setOAuthToken(options.accessToken)
        .setDeveloperKey(options.developerKey)
        .addView(sharedView)
        .addView(myDriveView)
        .setCallback((data) => {
          if (data.action === picker.Action.PICKED) {
            const doc = data.docs?.[0];
            if (doc?.id) {
              resolve({ id: doc.id, name: doc.name ?? "califit-gruppe.jsonl" });
              return;
            }
            resolve(null);
          } else if (data.action === picker.Action.CANCEL) {
            resolve(null);
          }
        })
        .build();
      built.setVisible(true);
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
