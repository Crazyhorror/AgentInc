import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// Avoid React 19 StrictMode double-mount with R3F / drei <Html> WebGL portals
createRoot(document.getElementById('root')!).render(<App />);
