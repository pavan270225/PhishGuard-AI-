import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LogOut, Shield, Link as LinkIcon, Barcode, Mail, LayoutDashboard, User } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";

export function Navbar() {
  const { user, logout, isAuthenticated } = useAuth();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <nav className="bg-white border-b border-slate-200 sticky z-50 top-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16 items-center">
          <div className="flex items-center gap-2">
            <Shield className="h-6 w-6 text-indigo-600" />
            <span className="font-bold text-lg tracking-tight">PhishGuard AI</span>
          </div>

          <div className="hidden md:flex items-center gap-6">
            <Link to="/" className={userMenuOpen ? "" : "text-indigo-600"}>
              <LayoutDashboard className="mr-2 h-4 w-4" /> Dashboard
            </Link>
            <Link to="/url-analyzer">
              <LinkIcon className="mr-2 h-4 w-4" /> URL Analyzer
            </Link>
            <Link to="/qr-analyzer">
              <Barcode className="mr-2 h-4 w-4" /> QR Scanner
            </Link>
            <Link to="/email-analyzer">
              <Mail className="mr-2 h-4 w-4" /> Email Analyzer
            </Link>
            {user?.role === "admin" && (
              <Link to="/admin">
                <User className="mr-2 h-4 w-4" /> Admin Dashboard
              </Link>
            )}
          </div>

          <div className="flex items-center gap-4">
            {!isAuthenticated ? (
              <div className="flex gap-3">
                <Link to="/login" className="btn-secondary text-sm">
                  Sign in
                </Link>
                <Link to="/register" className="btn-primary text-sm">
                  Get started
                </Link>
              </div>
            ) : (
              <div className="relative">
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex items-center gap-2"
                >
                  <span className="text-sm font-medium">{user?.username}</span>
                  <User className="h-4 w-4" />
                </button>
                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-48 bg-white border border-slate-200 rounded-lg shadow-lg py-2 z-50">
                    <div className="px-4 py-2 text-xs text-slate-500">{user?.role}</div>
                    <button
                      onClick={handleLogout}
                      className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50"
                    >
                      <LogOut className="mr-2 h-4 w-4" /> Sign out
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
