import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import {
  initPwaInstallCapture,
  registerPwaServiceWorker,
} from './components/common/pwaInstall';
import './index.css';

// Capture native PWA install prompt as early as possible (before React mounts / login finishes)
initPwaInstallCapture();
registerPwaServiceWorker();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
