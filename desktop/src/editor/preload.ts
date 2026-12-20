import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Board, Command } from '../engine/publishing/types.js'
import type { Asset, Day, Preset, Slot } from './day.js'

const api = {
  board: (): Promise<Board> => ipcRenderer.invoke('board'),
  simulation: (cmd: Command): Promise<Board> => ipcRenderer.invoke('simulation', cmd),
  subscribe: (callback: (board: Board) => void) => {
    const listener = (_: Electron.IpcRendererEvent, board: Board) => callback(board)
    ipcRenderer.on('board', listener)
    return () => {
      ipcRenderer.removeListener('board', listener)
    }
  },
  load: (): Promise<{ days: Record<string, Day>; settings: Preset; last?: string }> =>
    ipcRenderer.invoke('load'),
  save: (day: Day): Promise<void> => ipcRenderer.invoke('save', day),
  titles: (transcript: string, refresh: boolean): Promise<string[]> =>
    ipcRenderer.invoke('titles', transcript, refresh),
  select: (date: string) => ipcRenderer.invoke('select', date),
  attach: (slot: Slot, file?: File): Promise<Asset | undefined> =>
    ipcRenderer.invoke('attach', slot, file ? webUtils.getPathForFile(file) : undefined),
  reveal: (id: string) => ipcRenderer.invoke('reveal', id),
  copy: (text: string) => ipcRenderer.invoke('copy', text),
  visit: (index: number) => ipcRenderer.invoke('visit', index),
  export: (
    selection: Record<string, string[]>,
  ): Promise<{ folder: string; count: number } | false> => ipcRenderer.invoke('export', selection),
  exportFolder: (): Promise<string | undefined> => ipcRenderer.invoke('exportFolder'),
  chooseExportFolder: (): Promise<string | undefined> => ipcRenderer.invoke('chooseExportFolder'),
  revealExport: () => ipcRenderer.invoke('revealExport'),
}
contextBridge.exposeInMainWorld('studio', api)
declare global {
  interface Window {
    studio: typeof api
  }
}
