const {app, BrowserWindow, dialog, ipcMain} = require('electron');
const fs = require('fs');
const http = require('http');
const path = require('path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

let mainWindow = null;
let staticServer = null;
const pendingCliPaths = [];

function extractCliFilePaths(argv) {
  return argv
    .slice(app.isPackaged ? 1 : 2)
    .filter((arg) => arg && !arg.startsWith('--') && !arg.startsWith('-'))
    .filter((arg) => {
      try {
        return fs.existsSync(arg);
      } catch {
        return false;
      }
    });
}

function collectFilesRecursively(targetPath, baseFolder) {
  const results = [];
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    const rel = baseFolder
      ? path.relative(baseFolder, targetPath).replace(/\\/g, '/')
      : path.basename(targetPath);
    const buffer = fs.readFileSync(targetPath);
    results.push({
      name: path.basename(targetPath),
      relativePath: rel,
      size: stat.size,
      lastModified: stat.mtimeMs,
      data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
    });
  } else if (stat.isDirectory()) {
    const rootBase = baseFolder || path.dirname(targetPath);
    const entries = fs.readdirSync(targetPath);
    for (const entry of entries) {
      results.push(...collectFilesRecursively(path.join(targetPath, entry), rootBase));
    }
  }
  return results;
}

function dispatchPathsToRenderer(pathsList) {
  if (!pathsList.length) return;
  if (!mainWindow || mainWindow.webContents.isLoading()) {
    pendingCliPaths.push(...pathsList);
    return;
  }
  const files = [];
  for (const p of pathsList) {
    try {
      files.push(...collectFilesRecursively(p, null));
    } catch {
      // skip unreadable path
    }
  }
  if (files.length > 0) {
    mainWindow.webContents.send('opencopy:external-files', files);
  }
}

function startDistServer(distDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const safePath = path.normalize(reqPath === '/' ? '/index.html' : reqPath);
      let fullPath = path.join(distDir, safePath);
      if (!fullPath.startsWith(distDir) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        fullPath = path.join(distDir, 'index.html');
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, {'Content-Type': MIME_TYPES[ext] || 'application/octet-stream'});
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      staticServer = server;
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    const pathsList = extractCliFilePaths(argv);
    dispatchPathsToRenderer(pathsList);
  });

  app.whenReady().then(async () => {
    const iconPath = path.join(__dirname, '..', 'public', 'pwa-512x512.png');
    mainWindow = new BrowserWindow({
      width: 1320,
      height: 840,
      minWidth: 960,
      minHeight: 640,
      title: 'OpenCopy',
      icon: fs.existsSync(iconPath) ? iconPath : undefined,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    const initialPaths = extractCliFilePaths(process.argv);
    if (initialPaths.length > 0) {
      pendingCliPaths.push(...initialPaths);
    }

    mainWindow.webContents.on('did-finish-load', () => {
      if (pendingCliPaths.length > 0) {
        const queued = pendingCliPaths.splice(0, pendingCliPaths.length);
        dispatchPathsToRenderer(queued);
      }
    });

    const devUrl = process.env.OPENCOPY_DEV_URL;
    if (devUrl) {
      await mainWindow.loadURL(devUrl);
    } else {
      const distDir = path.join(__dirname, '..', 'dist');
      const localUrl = await startDistServer(distDir);
      await mainWindow.loadURL(localUrl);
    }
  });

  ipcMain.handle('opencopy:pick-folder', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
    });
    return res.canceled ? null : res.filePaths[0];
  });

  app.on('window-all-closed', () => {
    if (staticServer) {
      staticServer.close();
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
