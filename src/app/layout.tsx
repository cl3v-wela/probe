import type { Metadata } from "next";
import { TooltipProvider } from "@/components/ui/tooltip";
import { APP_BYLINE, APP_NAME } from "@/lib/app";
import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
  description: `${APP_BYLINE}. An inspection bot for web products and a release playbook generator for desktop apps.`,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full">
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
