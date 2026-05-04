import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://lyxaa.com'),
  title: {
    default: 'Lyxaa | Doctor-Led Preventive Healthcare',
    template: '%s | Lyxaa'
  },
  description:
    'Lyxaa is a doctor-led preventive healthcare brand for specialist consultations, wellness programs, and guided booking.',
  keywords: [
    'Lyxaa',
    'preventive healthcare',
    'doctor booking',
    'wellness programs',
    'specialist consultation',
    'Kozhikode healthcare'
  ],
  alternates: {
    canonical: '/'
  },
  icons: {
    icon: [
      {
        url: '/favicon-dark.svg',
        type: 'image/svg+xml',
        media: '(prefers-color-scheme: light)'
      },
      {
        url: '/favicon-light.svg',
        type: 'image/svg+xml',
        media: '(prefers-color-scheme: dark)'
      }
    ],
    shortcut: [
      {
        url: '/favicon-dark.svg',
        type: 'image/svg+xml',
        media: '(prefers-color-scheme: light)'
      },
      {
        url: '/favicon-light.svg',
        type: 'image/svg+xml',
        media: '(prefers-color-scheme: dark)'
      }
    ],
    apple: [
      {
        url: '/Submark%20LYXAA-01.png',
        type: 'image/png'
      }
    ]
  },
  openGraph: {
    type: 'website',
    url: '/',
    title: 'Lyxaa | Doctor-Led Preventive Healthcare',
    description:
      'Book consultations and explore preventive healthcare programs with Lyxaa.',
    siteName: 'Lyxaa'
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Lyxaa | Doctor-Led Preventive Healthcare',
    description:
      'Book consultations and explore preventive healthcare programs with Lyxaa.'
  }
};

const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'MedicalBusiness',
  name: 'Lyxaa',
  url: 'https://lyxaa.com',
  description:
    'Doctor-led preventive healthcare brand for consultations, wellness programs, and guided booking.',
  areaServed: 'IN',
  sameAs: ['https://www.linkedin.com/company/lyxaa']
};

const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Lyxaa',
  url: 'https://lyxaa.com',
  potentialAction: {
    '@type': 'SearchAction',
    target: 'https://lyxaa.com/?q={search_term_string}',
    'query-input': 'required name=search_term_string'
  }
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-horizon text-ink antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
