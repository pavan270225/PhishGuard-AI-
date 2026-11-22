import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { Navbar } from "./components/Navbar";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { Dashboard } from "./pages/Dashboard";
import { UrlAnalyzer } from "./pages/UrlAnalyzer";
import { QrAnalyzer } from "./pages/QrAnalyzer";
import { EmailAnalyzer } from "./pages/EmailAnalyzer";
import { Admin } from "./pages/Admin";
import { Login } from "./pages/Login";
import { Register } from "./pages/Register";

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route
        path="/"
        element={
          <ProtectedRoute roles={["analyst", "manager", "admin"]}>
            <Dashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/url-analyzer"
        element={
          <ProtectedRoute roles={["analyst", "manager", "admin"]}>
            <UrlAnalyzer />
          </ProtectedRoute>
        }
      />
      <Route
        path="/qr-analyzer"
        element={
          <ProtectedRoute roles={["analyst", "manager", "admin"]}>
            <QrAnalyzer />
          </ProtectedRoute>
        }
      />
      <Route
        path="/email-analyzer"
        element={
          <ProtectedRoute roles={["analyst", "manager", "admin"]}>
            <EmailAnalyzer />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute roles={["admin", "manager"]}>
            <Admin />
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Navbar />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <AppRoutes />
        </main>
      </BrowserRouter>
    </AuthProvider>
  );
}
