import { Navigate, Route, Routes } from "react-router-dom";
import { JobsPage } from "./Jobs";
import { StatisticsPage } from "./Statistics";
import { LogsPage } from "./Logs";
import { SettingsNavigation } from "./SettingsNavigation";

export function SystemPage() {
  return (
    <div className="page system-page">
      <SettingsNavigation scope="deployment" />
      <div className="system-content">
        <Routes>
          <Route path="jobs" element={<JobsPage />} />
          <Route path="statistics" element={<StatisticsPage />} />
          <Route path="logs" element={<LogsPage />} />
          <Route path="*" element={<Navigate to="/admin/operations/jobs" replace />} />
        </Routes>
      </div>
    </div>
  );
}
