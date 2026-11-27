import { Routes, Route } from "react-router";
import { LocaleProvider } from "@/components/LocaleControls";
import Home from "./pages/Home";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import Report from "./pages/Report";
import CrmPage from "./pages/CrmPage";
import DataPage from "./pages/DataPage";

export default function App() {
  return (
    <LocaleProvider>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/crm" element={<CrmPage />} />
        <Route path="/data" element={<DataPage />} />
        <Route path="/r/:token" element={<Report />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </LocaleProvider>
  );
}
