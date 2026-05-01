import { NextResponse, type NextRequest } from 'next/server';

const RECIPIENT_EMAIL = 'thaufeeq.lyxaa@gmail.com';

type BookingEmailPayload = {
  service?: string;
  doctor?: string;
  name?: string;
  phone?: string;
  email?: string;
  age?: string;
  notes?: string;
};

function clean(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (!origin) return true;

  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (!host) return false;

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  let payload: BookingEmailPayload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const service = clean(payload.service);
  const doctor = clean(payload.doctor);
  const name = clean(payload.name);
  const phone = clean(payload.phone);
  const email = clean(payload.email);
  const age = clean(payload.age);
  const notes = clean(payload.notes) || 'None provided';

  if (!service || !doctor || !name || !phone || !email || !age || !isValidEmail(email)) {
    return NextResponse.json({ error: 'Missing or invalid booking fields.' }, { status: 400 });
  }

  const response = await fetch(`https://formsubmit.co/ajax/${RECIPIENT_EMAIL}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      _subject: `New booking request: ${doctor} / ${service}`,
      _template: 'box',
      _captcha: 'false',
      _replyto: email,
      'Patient Name': name,
      'Phone Number': phone,
      'Email Address': email,
      Age: age,
      Doctor: doctor,
      Service: service,
      Notes: notes
    })
  });

  if (!response.ok) {
    return NextResponse.json({ error: 'Email provider rejected the booking request.' }, { status: 502 });
  }

  return NextResponse.json({ ok: true, mode: 'api-formsubmit' });
}
