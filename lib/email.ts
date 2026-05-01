import emailjs from '@emailjs/browser';

export type BookingPayload = {
  service: string;
  doctor: string;
  name: string;
  phone: string;
  email: string;
  age: string;
  notes?: string;
};

export type BookingSendResult = {
  mode: 'api-formsubmit' | 'emailjs' | 'formsubmit' | 'mailto';
};

const SERVICE_ID = process.env.NEXT_PUBLIC_EMAILJS_SERVICE_ID;
const TEMPLATE_ID = process.env.NEXT_PUBLIC_EMAILJS_TEMPLATE_ID;
const PUBLIC_KEY = process.env.NEXT_PUBLIC_EMAILJS_PUBLIC_KEY;
const RECIPIENT_EMAIL = 'thaufeeq.lyxaa@gmail.com';

function isConfiguredValue(value: string | undefined): value is string {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 && !normalized.startsWith('your_') && normalized !== 'changeme';
}

function validateEmailJSConfig(): boolean {
  const missing: string[] = [];
  if (!isConfiguredValue(SERVICE_ID)) missing.push('NEXT_PUBLIC_EMAILJS_SERVICE_ID');
  if (!isConfiguredValue(TEMPLATE_ID)) missing.push('NEXT_PUBLIC_EMAILJS_TEMPLATE_ID');
  if (!isConfiguredValue(PUBLIC_KEY)) missing.push('NEXT_PUBLIC_EMAILJS_PUBLIC_KEY');

  if (missing.length > 0) {
    console.warn(
      '[EmailJS] Missing environment variables — falling back to FormSubmit.\n' +
      'Missing: ' + missing.join(', ') + '\n' +
      'Set these in Netlify → Site settings → Environment variables.\n' +
      'Also ensure this domain is added to the allowed list in your EmailJS account.'
    );
    return false;
  }
  return true;
}

// Template keys sent to EmailJS must exactly match the template variables:
// to_email, name, phone, email, age, doctor, service, notes
function buildTemplateParams(payload: BookingPayload) {
  return {
    to_email: RECIPIENT_EMAIL,
    name: payload.name,
    phone: payload.phone,
    email: payload.email,
    from_email: payload.email,
    reply_to: payload.email,
    age: payload.age,
    doctor: payload.doctor,
    service: payload.service,
    notes: payload.notes || 'None provided'
  };
}

function buildMailtoUrl(payload: BookingPayload) {
  const subject = encodeURIComponent(`New booking request: ${payload.doctor} / ${payload.service}`);
  const body = encodeURIComponent(
    [
      `Service: ${payload.service}`,
      `Doctor: ${payload.doctor}`,
      `Name: ${payload.name}`,
      `Phone: ${payload.phone}`,
      `Email: ${payload.email}`,
      `Age: ${payload.age}`,
      `Notes: ${payload.notes || 'None provided'}`
    ].join('\n')
  );

  return `mailto:${RECIPIENT_EMAIL}?subject=${subject}&body=${body}`;
}

async function sendWithFormSubmit(payload: BookingPayload) {
  const response = await fetch(`https://formsubmit.co/ajax/${RECIPIENT_EMAIL}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      _subject: `New booking request: ${payload.doctor} / ${payload.service}`,
      _template: 'box',
      _captcha: 'false',
      _replyto: payload.email,
      'Patient Name': payload.name,
      'Phone Number': payload.phone,
      'Email Address': payload.email,
      Age: payload.age,
      Doctor: payload.doctor,
      Service: payload.service,
      Notes: payload.notes || 'None provided'
    })
  });

  if (!response.ok) {
    throw new Error('Form submission failed.');
  }

  return response.json();
}

async function sendWithBookingApi(payload: BookingPayload) {
  const response = await fetch('/api/booking-email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error('Booking email API failed.');
  }

  return response.json();
}

export async function sendBookingEmail(payload: BookingPayload): Promise<BookingSendResult> {
  try {
    await sendWithBookingApi(payload);
    return { mode: 'api-formsubmit' };
  } catch (error) {
    console.warn('[Booking API] Send failed — trying client fallback.', error);
  }

  if (validateEmailJSConfig() && SERVICE_ID && TEMPLATE_ID && PUBLIC_KEY) {
    try {
      await emailjs.send(SERVICE_ID, TEMPLATE_ID, buildTemplateParams(payload), PUBLIC_KEY);
      return { mode: 'emailjs' };
    } catch (error) {
      console.warn('[EmailJS] Send failed — falling back to FormSubmit.', error);
    }
  }

  try {
    await sendWithFormSubmit(payload);
    return { mode: 'formsubmit' };
  } catch {
    if (typeof window !== 'undefined') {
      window.location.href = buildMailtoUrl(payload);
    }

    return { mode: 'mailto' };
  }
}
