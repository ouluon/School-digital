import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AppUpdateToast } from './components/AppUpdateToast.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
    <AppUpdateToast />
  </ErrorBoundary>
);
