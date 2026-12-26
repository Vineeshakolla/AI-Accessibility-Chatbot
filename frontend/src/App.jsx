import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AccessibilityProvider } from './context/AccessibilityContext';
import { AudioNavigationProvider } from './context/AudioNavigationContext';
import { Layout } from './components/Layout';
import { LandingPage } from './pages/LandingPage';
import { DashboardPage } from './pages/DashboardPage';
import { VisionPage } from './pages/VisionPage';
import { DocumentReaderPage } from './pages/DocumentReaderPage';
import { VoiceAssistantPage } from './pages/VoiceAssistantPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { ToolsPage } from './pages/ToolsPage';

export function AppRoutes() {
  return (
    <AudioNavigationProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/vision" element={<VisionPage />} />
          <Route path="/reader" element={<DocumentReaderPage />} />
          <Route path="/voice" element={<VoiceAssistantPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/tools" element={<ToolsPage />} />
        </Routes>
      </Layout>
    </AudioNavigationProvider>
  );
}

export default function App() {
  return (
    <AccessibilityProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AccessibilityProvider>
  );
}
