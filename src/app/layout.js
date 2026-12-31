import './globals.css'
import ToastHost from '@/components/Toast'
import PwaClient from '@/components/PwaClient'
import { Fraunces, Manrope, IBM_Plex_Mono } from 'next/font/google'

// Display: Fraunces — variable editorial serif with SOFT + WONK axes
// (the "twisted" swashes and quirky curves on headings and italic phrases).
const display = Fraunces({
  subsets: ['latin'],
  axes: ['SOFT', 'WONK', 'opsz'],
  style: ['normal', 'italic'],
  variable: '--font-display',
  display: 'swap',
})

const body = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-body',
  display: 'swap',
})

const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
})

export const metadata = {
  metadataBase: new URL('https://ojt-qr.vercel.app'),
  title: 'OJT Pass — ISUFST Dingle Campus',
  description: 'On-the-Job Training attendance tracker with QR scanning for intern hour tracking | CICI Department',
  applicationName: 'OJT Pass',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'OJT Pass',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'OJT Pass — ISUFST Dingle Campus',
    description: 'On-the-Job Training attendance tracker with QR scanning for intern hour tracking | CICI Department',
    url: 'https://ojt-qr.vercel.app',
    siteName: 'OJT Pass',
    images: [{ url: '/icons/icon-512.png', width: 512, height: 512, alt: 'OJT Pass logo' }],
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'OJT Pass — ISUFST Dingle Campus',
    description: 'On-the-Job Training attendance tracker with QR scanning for intern hour tracking | CICI Department',
    images: ['/icons/icon-512.png'],
  },
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FFFFFF' },
    { media: '(prefers-color-scheme: dark)', color: '#0C0C0F' },
  ],
}

// Runs before first paint so the saved theme never flashes.
const themeInit = `try{var t=localStorage.getItem('ojt-theme');document.documentElement.dataset.theme=t==='dark'?'dark':'light'}catch(e){document.documentElement.dataset.theme='light'}`

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <div className="grain" aria-hidden="true" />
        {children}
        <ToastHost />
        <PwaClient />
      </body>
    </html>
  )
}
