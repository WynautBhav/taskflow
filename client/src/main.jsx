import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import OfflineBanner from './components/system/OfflineBanner.jsx';
import { registerPwa } from './lib/pwa.js';

registerPwa();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
    <OfflineBanner />
  </StrictMode>,
);
