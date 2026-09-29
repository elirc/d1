import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "Real-time Kanban Board",
  description: "Collaborative Kanban board with real-time sync"
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-950 text-slate-100">{children}</body>
    </html>
  );
}
