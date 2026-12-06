import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'
import { LivingHueAtmosphere } from '@/components/living-hue-atmosphere'

const louizeDisplay = localFont({
  src: [
    {
      path: './fonts/playfair-display-normal.woff2',
      weight: '400 500',
      style: 'normal',
    },
    {
      path: './fonts/playfair-display-italic.woff2',
      weight: '400 500',
      style: 'italic',
    },
  ],
  variable: '--font-louize',
  display: 'swap',
})
const nunitoEyebrow = localFont({
  src: './fonts/nunito-normal.woff2',
  weight: '600 700',
  variable: '--font-nunito',
  display: 'swap',
})
const avenirBody = localFont({
  src: './fonts/dm-sans-normal.woff2',
  weight: '400 500',
  variable: '--font-avenir',
  display: 'swap',
})
const interUi = localFont({
  src: './fonts/inter-normal.woff2',
  weight: '400 500',
  variable: '--font-inter',
  display: 'swap',
})

export const metadata: Metadata = {
  title:
    'Ninaivosai \u2014 Voice Preservation & Memory Vault \u00b7 Powered by Gnani AI',
  description:
    'An empathetic AI biographer powered by Gnani AI. Preserve a loved one\u2019s voice across nine Indian languages and English, conduct acoustic-aware guided interviews, and seal family memories in AES-256 time-locked capsules.',
  manifest: '/manifest.json',
  icons: {
    icon: { url: '/icon.svg', type: 'image/svg+xml' },
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f9fafc' },
    { media: '(prefers-color-scheme: dark)', color: '#0d0e13' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`light ${louizeDisplay.variable} ${nunitoEyebrow.variable} ${avenirBody.variable} ${interUi.variable}`}
    >
      <body className="font-avenir-body relative bg-[var(--background)] text-[var(--foreground)] antialiased selection:bg-[#ff5924]/15 selection:text-[var(--accent-ember)]">
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('ninaivosai-theme');document.documentElement.classList.toggle('dark',t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches));document.documentElement.classList.toggle('light',!document.documentElement.classList.contains('dark'))}catch(e){}",
          }}
        />
        <LivingHueAtmosphere />
        {/* Global Tactile Paper Grain Overlay */}
        <div
          aria-hidden="true"
          className="paper-grain-overlay pointer-events-none fixed inset-0 z-[9999]"
        />
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
