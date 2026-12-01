import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { DesktopNavigation } from '../_components/DesktopNavigation';
import '../styles.css';

createRoot(document.getElementById('App')!).render(
  <React.StrictMode>
    <DesktopNavigation page="settings">
      <App />
    </DesktopNavigation>
  </React.StrictMode>,
);
