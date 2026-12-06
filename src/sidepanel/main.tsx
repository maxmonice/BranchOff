import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/glass.css';
import { App } from './pages/App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
