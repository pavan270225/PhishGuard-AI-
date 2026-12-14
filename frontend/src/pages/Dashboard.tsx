import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { Shield, Link as LinkIcon, Barcode, Mail } from "lucide-react";

export function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const stats = [
    { title: "URLs Analyzed", value: "1,204", icon: <LinkIcon />, color: "text-indigo-600" },
    { title: "QR Codes Scanned", value: "89", icon: <Barcode />, color: "text-amber-600" },
    { title: "Emails Scanned", value: "203", icon: <Mail />, color: "text-blue-600" },
    { title: "Threats Detected", value: "12", icon: <Shield />, color: "text-red-600" },
  ];

  const Card = ({ children }: { children: React.ReactNode }) => (
    <div className="bg-white border border-slate-200 rounded-lg p-6">{children}</div>
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-3xl font-bold">Dashboard</h1>
          <p className="text-slate-600">Overview of your phishing detection activity</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="px-2 py-1 text-xs font-medium bg-slate-100 text-slate-600 rounded">
            {user?.role}
          </span>
          <button
            onClick={() => {
              logout();
              navigate("/login");
            }}
            className="text-sm text-slate-500 hover:text-red-600"
          >
            Sign out
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <Card key={stat.title}>
            <div className="flex justify-between items-start">
              <div>
                <p className="text-sm text-slate-500">{stat.title}</p>
                <p className="text-2xl font-bold">{stat.value}</p>
              </div>
              <div className="p-2 rounded-lg bg-slate-100">{stat.icon}</div>
            </div>
          </Card>
        ))}
      </div>

      <Card>
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">Quick Actions</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Link to="/url-analyzer" className="flex items-center gap-3 p-4 border rounded-lg hover:bg-indigo-50 cursor-pointer">
            <LinkIcon className="h-5 w-5 text-indigo-600" />
            <span>Analyze URL</span>
          </Link>
          <Link to="/qr-analyzer" className="flex items-center gap-3 p-4 border rounded-lg hover:bg-amber-50 cursor-pointer">
            <Barcode className="h-5 w-5 text-amber-600" />
            <span>Scan QR Code</span>
          </Link>
          <Link to="/email-analyzer" className="flex items-center gap-3 p-4 border rounded-lg hover:bg-blue-50 cursor-pointer">
            <Mail className="h-5 w-5 text-blue-600" />
            <span>Analyze Email</span>
          </Link>
        </div>
      </Card>
    </div>
  );
}
