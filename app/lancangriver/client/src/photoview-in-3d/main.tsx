import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';
import { DesktopNavigation } from '../_components/DesktopNavigation';

const rootElement = document.getElementById('App') ?? document.body;

createRoot(rootElement).render(
  <React.StrictMode>
    <DesktopNavigation page="photos">
      <App />
    </DesktopNavigation>
  </React.StrictMode>,
);
