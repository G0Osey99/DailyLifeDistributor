import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { app, BrowserWindow, clipboard, dialog, ipcMain, net, protocol, shell } from 'electron'
import { z } from 'zod'
import example from '../../examples/daily-life.series.json' with { type: 'json' }
import { parseSeries } from '../engine/config.js'
import { getSeries, getSetting, openStore, saveSeries, setSetting } from '../engine/db/index.js'
import { publishing } from '../engine/publishing/service.js'
import { KeychainSecrets } from '../engine/secrets.js'
import { claudeClient, suggestTitles } from '../engine/titles.js'
import { outputs, platforms, preset, slots } from './day.js'
import { attach, extensions, loadDays, packet, resolveFile, saveDay } from './store.js'

app.setName('Airfold')
protocol.registerSchemesAsPrivileged([
  { scheme: 'asset', privileges: { standard: true, secure: true, stream: true } },
])
if (!app.requestSingleInstanceLock()) app.quit()
else
  app.whenReady().then(() => {
    app.dock?.setIcon(fileURLToPath(new URL('airfold.png', import.meta.url)))
    const db = openStore()
    const series = getSeries(db, example.id) ?? parseSeries({ ...example, sheet: undefined })
    if (!getSeries(db, series.id)) saveSeries(db, series)
    const settings = preset(series)
    const win = new BrowserWindow({
      width: 1380,
      height: 910,
      minWidth: 1070,
      minHeight: 700,
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 16, y: 13 },
      backgroundColor: '#faf9f6',
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        preload: fileURLToPath(new URL('preload.cjs', import.meta.url)),
      },
    })
    app.on('second-instance', () => {
      win.restore()
      win.focus()
    })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    protocol.handle('asset', async (req) => {
      try {
        const path = resolveFile(db, z.uuid().parse(new URL(req.url).hostname))
        return await net.fetch(pathToFileURL(path).href, { headers: req.headers })
      } catch {
        return new Response(null, { status: 404 })
      }
    })
    const simulator = publishing(db, series)
    const notify = () => {
      if (!win.isDestroyed()) win.webContents.send('board', simulator.queue.board())
    }
    const timer = setInterval(() => {
      try {
        if (simulator.queue.tick()) notify()
      } catch {
        clearInterval(timer)
        dialog.showErrorBox(
          'Simulation paused',
          'Airfold could not save the queue. Check disk space and reopen the app to resume from the last checkpoint.',
        )
      }
    }, 450)
    app.on('will-quit', () => clearInterval(timer))
    ipcMain.handle('simulation', async (_, cmd) => {
      const result = await simulator.command(cmd)
      notify()
      return result
    })
    ipcMain.handle('board', () => simulator.queue.board())
    const keychain = new KeychainSecrets()
    ipcMain.handle('titles', async (_, transcript, refresh) => {
      const result = await suggestTitles(
        db,
        series,
        z.string().max(200_000).parse(transcript),
        () => claudeClient(() => keychain.get('anthropic.api_key')),
        z.boolean().parse(refresh),
      )
      return result.titles
    })
    ipcMain.handle('load', () => ({
      days: loadDays(db, series.id),
      settings,
      last: getSetting(db, 'editor.date'),
    }))
    ipcMain.handle('select', (_, date) => setSetting(db, 'editor.date', z.iso.date().parse(date)))
    ipcMain.handle('save', (_, day) => saveDay(db, series.id, day))
    ipcMain.handle('attach', async (_, key, path) => {
      const slot = z.enum(slots).parse(key)
      const selected =
        path ??
        (
          await dialog.showOpenDialog(win, {
            properties: ['openFile'],
            filters: [{ name: slot, extensions: extensions[slot] }],
          })
        ).filePaths[0]
      if (selected) return attach(db, selected, slot)
    })
    const destinations = [
      'https://studio.youtube.com/',
      'https://creators.spotify.com/',
      'https://wistia.com/login',
      'https://vistasocial.com/',
      series.destinations['rock-daily'].baseUrl,
      series.destinations['rock-email'].baseUrl,
    ]
    ipcMain.handle('visit', (_, index) => {
      const url = destinations[z.int().min(0).max(5).parse(index)]
      if (url?.startsWith('https://')) return shell.openExternal(url)
      throw Error('Set up the destination URL in your series first.')
    })
    ipcMain.handle('copy', (_, text) => clipboard.writeText(z.string().parse(text)))
    ipcMain.handle('reveal', (_, id) => shell.showItemInFolder(resolveFile(db, z.uuid().parse(id))))
    const shown = (path: string) =>
      path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path
    const savedFolder = () => {
      const path = getSetting<string>(db, 'export.folder')
      return path && existsSync(path) ? path : undefined
    }
    async function chooseFolder() {
      const path = (
        await dialog.showOpenDialog(win, {
          title: 'Choose a folder for handoffs',
          properties: ['openDirectory', 'createDirectory'],
        })
      ).filePaths[0]
      if (path) setSetting(db, 'export.folder', path)
      return path
    }
    let lastExport: string | undefined
    ipcMain.handle('exportFolder', () => {
      const path = savedFolder()
      return path && shown(path)
    })
    ipcMain.handle('chooseExportFolder', async () => {
      const path = await chooseFolder()
      return path && shown(path)
    })
    ipcMain.handle('revealExport', () => lastExport && shell.showItemInFolder(lastExport))
    ipcMain.handle('export', async (_, selection) => {
      const request = z.record(z.iso.date(), z.array(z.enum(platforms)).nonempty()).parse(selection)
      const days = loadDays(db, series.id)
      const deliveries = Object.entries(request).map(([date, names]) => {
        const day = days[date]
        if (!day) throw Error(`No saved entry for ${date}.`)
        return { day, selected: outputs(day, settings).filter((o) => names.includes(o.name)) }
      })
      const parent = savedFolder() ?? (await chooseFolder())
      if (!parent) return false
      const folder = await packet(db, parent, deliveries)
      lastExport = folder
      return {
        folder: shown(folder),
        count: deliveries.reduce((sum, d) => sum + d.selected.length, 0),
      }
    })
    win.loadFile(fileURLToPath(new URL('index.html', import.meta.url)))
    app.on('window-all-closed', () => app.quit())
    app.on('will-quit', () => db.close())
  })
