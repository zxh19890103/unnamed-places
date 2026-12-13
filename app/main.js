import { app, BrowserWindow, dialog, ipcMain, Menu } from 'electron';
import { spawn } from 'node:child_process';
import { readdir, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

import path, { extname, join } from 'node:path';
import exifr from 'exifr';

import { __dirname } from './context.js';

const userDataPath = app.getPath('userData');
const sessionDataPath = app.getPath('sessionData');
app.setName('Unamed Places');
app.setPath('userData', userDataPath);
app.setPath('sessionData', sessionDataPath);

const DEV_CLIENT_URL = process.env.ELECTRON_RENDERER_URL || 'http://localhost:5173';
const SERVICE_PORT = process.env.PORT || '4050';

const DESKTOP_PAGES = [
  { label: 'Home', route: '/', file: 'index.html' },
  { label: 'Photos', route: '/photoview-in-3d', file: 'src/photoview-in-3d/index.html' },
  { label: 'Jobs', route: '/jobs', file: 'src/jobs/index.html' },
  { label: 'Create Jobs', route: '/jobs-create', file: 'src/jobs-create/index.html' },
  { label: 'Settings', route: '/photo-settings', file: 'src/photo-settings/index.html' },
  { label: 'About', route: '/about', file: 'src/about/index.html' },
];

let bundledServiceProcess = null;
let mainWindow = null;

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.heic', '.webp']);

const scanFolderForGeotaggedPhotos = async (rootPath) => {
  const entries = await readdir(rootPath, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(rootPath, entry.name))
    .filter((filePath) => IMAGE_EXTENSIONS.has(extname(filePath).toLowerCase()));

  const records = [];

  for (const filePath of files) {
    const gps = await exifr.gps(filePath).catch(() => null);

    if (!gps || typeof gps.latitude !== 'number' || typeof gps.longitude !== 'number') {
      continue;
    }

    records.push({
      id: filePath,
      filePath,
      lat: gps.latitude,
      lng: gps.longitude,
      takenAt: null,
    });
  }

  return records;
};

const startBundledService = () => {
  if (!app.isPackaged || bundledServiceProcess) {
    console.log('Skipping bundled service start (not packaged or already running)');
    return;
  }

  const serviceRootDir = join(process.resourcesPath, 'lancangriver', 'serve');
  const serviceEntry = join(serviceRootDir, 'dist', 'server.js');
  const serviceCwd = serviceRootDir;

  bundledServiceProcess = spawn(process.execPath, [serviceEntry], {
    cwd: serviceCwd,
    stdio: 'inherit',
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      PORT: SERVICE_PORT,
    },
  });

  bundledServiceProcess.on('exit', (code, signal) => {
    console.log(`Bundled service exited (code=${code}, signal=${signal})`);
    bundledServiceProcess = null;
  });
};

const stopBundledService = () => {
  if (bundledServiceProcess && !bundledServiceProcess.killed) {
    console.log('Stopping bundled service...');
    bundledServiceProcess.kill('SIGTERM');
  }
};

const waitForDevClient = async () => {
  const deadline = Date.now() + 15_000;
  let lastError;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(DEV_CLIENT_URL, { signal: AbortSignal.timeout(1_000) });
      await response.body?.cancel();
      if (response.ok) return;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await delay(250);
  }

  throw new Error(
    `Client server is not ready at ${DEV_CLIENT_URL}. Run npm run dev from the repository root, ` +
      `or start npm run dev:client before Electron. Last error: ${lastError?.message}`,
  );
};

const navigateToPage = async (page) => {
  const win = mainWindow;
  if (!win || win.isDestroyed()) {
    console.warn(`Cannot open ${page.label}: no application window is available`);
    return;
  }

  try {
    if (app.isPackaged) {
      await win.loadFile(join(__dirname, 'lancangriver', 'client', 'dist', page.file));
    } else {
      await win.loadURL(new URL(page.route, DEV_CLIENT_URL).href);
    }
  } catch (error) {
    if (error.code === 'ERR_ABORTED') {
      console.info(`Navigation to ${page.label} was interrupted`);
      return;
    }
    console.error(`Failed to open ${page.label}:`, error);
    if (!win.isDestroyed()) dialog.showErrorBox(`Unable to open ${page.label}`, error.message);
  }
};

const createWindow = async () => {
  const win = new BrowserWindow({
    title: app.getName(),
    width: 1280,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: true,
    },
  });
  mainWindow = win;

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  win.on('page-title-updated', (event) => {
    event.preventDefault();
  });

  try {
    if (!app.isPackaged) {
      await waitForDevClient();
      if (!win.isDestroyed()) await win.loadURL(DEV_CLIENT_URL);
    } else {
      await win.loadFile(join(__dirname, 'lancangriver', 'client', 'dist', 'index.html'));
    }
  } catch (error) {
    console.error('Failed to open application window:', error);
    dialog.showErrorBox('Unable to start Unamed Places', error.message);
    if (!win.isDestroyed()) win.destroy();
  }
};

app.whenReady().then(() => {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu', label: app.getName() }] : []),
      {
        label: 'Menu',
        submenu: DESKTOP_PAGES.map((page) => ({
          label: page.label,
          click: () => navigateToPage(page),
        })),
      },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ]),
  );

  ipcMain.handle('photos:pick-directories', async (event) => {
    const senderUrl = new URL(event.senderFrame.url);
    const clientDist = join(__dirname, 'lancangriver', 'client', 'dist');
    let trusted = false;
    if (app.isPackaged && senderUrl.protocol === 'file:') {
      const relative = path.relative(clientDist, fileURLToPath(senderUrl));
      trusted =
        relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
    } else if (!app.isPackaged) {
      trusted = senderUrl.origin === new URL(DEV_CLIENT_URL).origin;
    }
    if (!trusted || event.senderFrame !== event.sender.mainFrame) {
      throw new Error('Photo folder selection is restricted to the application');
    }

    const owner = BrowserWindow.fromWebContents(event.sender);
    const selection = await dialog.showOpenDialog(owner, {
      title: 'Select photo folders',
      properties: ['openDirectory', 'multiSelections'],
    });
    if (selection.canceled) return { canceled: true, roots: [] };
    const roots = await Promise.all(selection.filePaths.map((root) => realpath(root)));
    return { canceled: false, roots: [...new Set(roots)] };
  });

  ipcMain.handle('photos:pick-and-load', async () => {
    const focusedWindow = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];

    const selection = await dialog.showOpenDialog(focusedWindow, {
      title: 'Select photo folder',
      properties: ['openDirectory'],
    });

    if (selection.canceled || selection.filePaths.length === 0) {
      return [];
    }

    return scanFolderForGeotaggedPhotos(selection.filePaths[0]);
  });

  startBundledService();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  ipcMain.removeHandler('photos:pick-directories');
  ipcMain.removeHandler('photos:pick-and-load');
  stopBundledService();
});
