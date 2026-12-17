import type { Metadata, Viewport } from 'next';
import ThemeSync from '@/components/ThemeSync';
import '../../../src/shared/tokens.css';
import './globals.css';
import Footer from '@/components/Footer';
import Header from '@/components/Header';
import { siteUrl } from '@/lib/server';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: 'Web Whimsy: make the internet yours', template: '%s · Web Whimsy' },
  description: 'A community library of themes for the websites you use every day. Discover one, preview it, and apply it with the Web Whimsy extension.',
  openGraph: { title: 'Web Whimsy', description: 'Make the internet yours.', type: 'website' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        {/* before anything is drawn: the theme someone picked */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme.js" />
        <script src="/visit.js" defer />
      </head>
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        <ThemeSync />
        <Header />
        <main id="main" className="container page">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
