import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { CompanionView } from './components/CompanionView';
import './styles.css';

const Root = window.location.hash === '#companion' ? CompanionView : App;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
