import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PUBLIC_WEB_ORIGIN ?? "http://localhost:3000"),
  title: "Agent Guild — 游戏化教学平台",
  description: "面向教学场景的像素风 Web RPG Agent 世界",
  openGraph: {
    title: "老师工作台 — 像素教学指挥中心",
    description: "实时查看课堂进度、Agent 状态、评审队列与学生关注事项。",
    type: "website",
    locale: "zh_CN",
    images: [
      {
        url: "/teacher-dashboard-social.png",
        width: 1200,
        height: 630,
        alt: "老师工作台像素教学指挥中心",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "老师工作台 — 像素教学指挥中心",
    description: "实时查看课堂进度、Agent 状态、评审队列与学生关注事项。",
    images: ["/teacher-dashboard-social.png"],
  },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0d1426",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <a className="skip-link" href="#app-content">
          跳到主要内容
        </a>
        <div id="app-content" tabIndex={-1}>
          {children}
        </div>
      </body>
    </html>
  );
}
