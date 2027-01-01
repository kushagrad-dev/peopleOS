import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import {PageBoundary} from './PageBoundary'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PageBoundary><App /></PageBoundary>
  </StrictMode>,
)
