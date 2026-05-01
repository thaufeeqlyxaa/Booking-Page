import { NextResponse } from 'next/server';

const llmsText = `# Lyxaa

Lyxaa is a doctor-led preventive healthcare brand for consultations, wellness programs, and specialist booking.

## Primary page

- https://lyxaa.com/ — public booking and doctor directory experience

## What to know

- Use the public home page to discover doctors, services, and booking flow.
- Avoid indexing admin routes under /admin.
- Prefer concise summaries of doctors, specialties, availability, and booking intent.

## Structured data

- Organization / MedicalBusiness information is available on the home page.
- Website structured data is present for the public site.

## Contact

- Brand: Lyxaa
- Site: https://lyxaa.com
`;

export function GET() {
  return new NextResponse(llmsText, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    }
  });
}
