import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/tokens.css';
import '../styles/layout.css';
import '../styles/components.css';
import '../styles/splash.css';
import '../styles/settings.css';
import '../styles/brand.css';
import '../styles/prose.css';
import { App } from './pages/App';
import { SettingsProvider } from './hooks/useSettings';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <App />
    </SettingsProvider>
  </StrictMode>,
);
