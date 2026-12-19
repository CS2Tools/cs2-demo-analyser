import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('__cs2Bridge', {
  rpc: (route: string, params: unknown): Promise<unknown> =>
    ipcRenderer.invoke('rpc', route, params),

  on: (channel: string, cb: (msg: unknown) => void): (() => void) => {
    const listener = (_event: unknown, msg: unknown) => cb(msg);
    ipcRenderer.on(`channel:${channel}`, listener);
    return () => ipcRenderer.removeListener(`channel:${channel}`, listener);
  },

  assetUrl: (kind: string, id: string): string =>
    `app://cs2/assets/${kind === 'overlay' ? 'radar' : kind}/${id}`,

  pathForFile: (file: File): string | null => {
    try {
      return webUtils.getPathForFile(file) || null;
    } catch {
      return null;
    }
  },

  pickDemos: (): Promise<string[]> => ipcRenderer.invoke('pick-demos'),

  saveFile: (suggestedName: string, data: ArrayBuffer): Promise<boolean> =>
    ipcRenderer.invoke('save-file', suggestedName, data),

  // Instalador do Servidor de Utilitarias (ADR 0014). So responde no processo --practice-installer.
  installer: {
    info: (): Promise<unknown> => ipcRenderer.invoke('instalador:info'),
    escolher: (): Promise<string | null> => ipcRenderer.invoke('instalador:escolher'),
    verificar: (pasta: string): Promise<unknown> => ipcRenderer.invoke('instalador:verificar', pasta),
    instalar: (pasta: string): Promise<unknown> => ipcRenderer.invoke('instalador:instalar', pasta),
    cancelar: (): Promise<void> => ipcRenderer.invoke('instalador:cancelar'),
    fechar: (): Promise<void> => ipcRenderer.invoke('instalador:fechar'),
  },
});
