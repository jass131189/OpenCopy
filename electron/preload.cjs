const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('openCopyDesktop', {
  isDesktop: true,
  pickFolder: () => ipcRenderer.invoke('opencopy:pick-folder'),
  onExternalFiles: (callback) => {
    const listener = (_event, files) => callback(files);
    ipcRenderer.on('opencopy:external-files', listener);
    return () => ipcRenderer.removeListener('opencopy:external-files', listener);
  },
});
