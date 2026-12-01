import React from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';
import { DesktopNavigation } from '../_components/DesktopNavigation';
import 'leaflet/dist/leaflet.css';
import '../styles.css';

const rootElement = document.getElementById('App') ?? document.body;

createRoot(rootElement).render(
  <React.StrictMode>
    <DesktopNavigation page="jobs-create">
      <App />
    </DesktopNavigation>
  </React.StrictMode>,
);
