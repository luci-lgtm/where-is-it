import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles.css';
import { LayoutEditor } from './LayoutEditor.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LayoutEditor />
  </StrictMode>,
);
