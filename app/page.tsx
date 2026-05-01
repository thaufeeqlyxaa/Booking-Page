'use client';

/* eslint-disable @next/next/no-img-element */

import { FormEvent, type InputHTMLAttributes, type ReactNode, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { fetchDoctors, fetchServices, insertBooking, type DbDoctor, type DbService } from '@/lib/supabase-api';
import { sendBookingEmail } from '@/lib/email';

// Adapters: map DbDoctor/DbService to the shape the UI expects
type Doctor = DbDoctor & { image: string; slot: string; topics: string[]; hours: string; languages: string; };
type Service = DbService;

type BookingStep = 'service' | 'details' | 'review' | 'success';

type BookingDetails = {
  name: string;
  phone: string;
  email: string;
  age: string;
  notes: string;
};

const initialDetails: BookingDetails = {
  name: '',
  phone: '',
  email: '',
  age: '',
  notes: ''
};

const panelMotion = {
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -16 }
};

export default function Home() {
  const [doctorCatalog, setDoctorCatalog] = useState<Doctor[]>([]);
  const [serviceCatalog, setServiceCatalog] = useState<Service[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [activeDoctor, setActiveDoctor] = useState<Doctor | null>(null);
  const [previewDoctor, setPreviewDoctor] = useState<Doctor | null>(null);
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [step, setStep] = useState<BookingStep>('service');
  const [details, setDetails] = useState<BookingDetails>(initialDetails);
  const [showErrors, setShowErrors] = useState(false);
  const [submitState, setSubmitState] = useState<'idle' | 'loading'>('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [deliveryMode, setDeliveryMode] = useState<'api-formsubmit' | 'emailjs' | 'formsubmit' | 'mailto' | null>(null);

  useEffect(() => {
    async function loadCatalog() {
      setCatalogLoading(true);
      const [dbDoctors, dbServices] = await Promise.all([fetchDoctors(), fetchServices()]);
      // Normalise DbDoctor → Doctor shape
      const doctors: Doctor[] = dbDoctors.map((d) => ({
        ...d,
        image: d.image_url || '/images/doctors/doctor-1.svg',
        slot: d.slot ?? 'Available',
        topics: d.topics ?? [],
        hours: d.hours ?? '',
        languages: d.languages ?? '',
      }));
      setDoctorCatalog(doctors);
      setServiceCatalog(dbServices);
      setSelectedService(dbServices[0] ?? null);
      setCatalogLoading(false);
    }
    loadCatalog();
  }, []);

  const validationErrors = useMemo(() => {
    const errors: Partial<Record<keyof BookingDetails, string>> = {};

    if (!details.name.trim()) errors.name = 'Name is required.';

    if (!details.phone.trim()) {
      errors.phone = 'Phone is required.';
    } else if (!/^\+?[0-9\s-]{7,15}$/.test(details.phone.trim())) {
      errors.phone = 'Enter a valid phone number.';
    }

    if (!details.email.trim()) {
      errors.email = 'Email is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email.trim())) {
      errors.email = 'Enter a valid email address.';
    }

    if (!details.age.trim()) {
      errors.age = 'Age is required.';
    } else {
      const ageNumber = Number(details.age);
      if (Number.isNaN(ageNumber) || ageNumber <= 0 || ageNumber > 120) {
        errors.age = 'Age must be between 1 and 120.';
      }
    }

    return errors;
  }, [details]);

  const resetBooking = () => {
    setActiveDoctor(null);
    setPreviewDoctor(null);
    setSelectedService(serviceCatalog[0] ?? null);
    setStep('service');
    setDetails(initialDetails);
    setShowErrors(false);
    setSubmitError(null);
    setSubmitState('idle');
    setDeliveryMode(null);
  };

  const beginBooking = (doctor: Doctor) => {
    setActiveDoctor(doctor);
    setPreviewDoctor(null);
    setSelectedService(serviceCatalog[0] ?? null);
    setStep('service');
    setDetails(initialDetails);
    setShowErrors(false);
    setSubmitError(null);
    setSubmitState('idle');
    setDeliveryMode(null);
  };

  const updateDetails = (field: keyof BookingDetails, value: string) => {
    setDetails((prev) => ({ ...prev, [field]: value }));
    setSubmitError(null);
  };

  const continueToReview = () => {
    setShowErrors(true);
    if (Object.keys(validationErrors).length > 0) return;
    setStep('review');
  };

  const submitBooking = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitState === 'loading') return;
    if (!activeDoctor || !selectedService) return;

    setShowErrors(true);
    if (Object.keys(validationErrors).length > 0) return;

    setSubmitState('loading');
    setSubmitError(null);

    // 1. Save to Supabase (primary — non-blocking on email failure)
    insertBooking({
      doctor_id: activeDoctor.id,
      service_id: selectedService.id,
      name: details.name.trim(),
      phone: details.phone.trim(),
      email: details.email.trim(),
      age: details.age.trim(),
      notes: details.notes.trim() || 'None provided',
    }).catch((err) => console.error('Supabase booking insert error:', err));

    // 2. Send email notification. EmailJS failures fall back inside sendBookingEmail().
    try {
      const result = await sendBookingEmail({
        service: selectedService.name,
        doctor: activeDoctor.name,
        name: details.name.trim(),
        phone: details.phone.trim(),
        email: details.email.trim(),
        age: details.age.trim(),
        notes: details.notes.trim() || 'None provided'
      });
      setDeliveryMode(result.mode);
    } catch (emailError) {
      console.error('Email notification failed:', emailError);
      setSubmitError('Booking was saved, but email delivery failed. Please contact the team directly.');
      setSubmitState('idle');
      return;
    }

    setSubmitState('idle');
    setStep('success');
  };

  return (
    <main className="min-h-screen overflow-hidden bg-white text-ink">
      <header className="relative z-10 border-b border-black/6 bg-white/72 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-6 sm:px-8 lg:px-10">
          <div className="flex items-center">
            <img src="/logo.svg" alt="Lyxaa" className="h-12 object-contain sm:h-14" />
          </div>
        </div>
      </header>

      <section className="relative z-10 mx-auto max-w-[1400px] px-6 py-14 sm:px-8 sm:py-16 lg:px-12">
        <AnimatePresence mode="wait">
          {!activeDoctor ? (
            <motion.div key="directory" {...panelMotion} transition={{ duration: 0.3 }} className="space-y-14">
              
              {/* SECTION 1 — HERO */}
              <div className="mx-auto max-w-[760px] space-y-4 text-center">
                <p className="text-[12px] font-bold uppercase tracking-[0.15em] text-ink/40">Doctor Directory</p>
                <h1 className="text-[2.2rem] font-semibold tracking-tight text-ink sm:text-[2.7rem]">
                  Find the right specialist.
                </h1>
                <p className="mx-auto max-w-2xl text-[16px] leading-[1.6] text-ink/50">
                  Lyxaa is a doctor-led preventive healthcare brand. Select a provider below to view qualifications,
                  clinical focus, and session availability.
                </p>
              </div>

              {catalogLoading ? (
                <div className="px-6 py-16 text-center">
                  <p className="text-[15px] text-ink/40 font-medium animate-pulse">Loading doctors from database...</p>
                </div>
              ) : doctorCatalog.length > 0 ? (
                <motion.div
                  variants={directoryGridMotion}
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true, amount: 0.1 }}
                  className="mx-auto mt-6 flex max-w-[1240px] flex-wrap justify-center gap-x-7 gap-y-8"
                >
                  {doctorCatalog.map((doctor) => (
                    <DoctorCardRedesigned
                      key={doctor.id}
                      doctor={doctor}
                      onPreview={() => setPreviewDoctor(doctor)}
                      onBook={() => beginBooking(doctor)}
                    />
                  ))}
                </motion.div>
              ) : (
                <div className="section-card px-6 py-12 text-center">
                  <p className="text-sm text-ink/58">
                    {doctorCatalog.length === 0
                      ? 'No doctors have been added yet. Use the admin area to create profiles.'
                      : 'No doctors are available right now.'}
                  </p>
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div key="booking" {...panelMotion} transition={{ duration: 0.28 }} className="space-y-6">
              <div className="section-card overflow-hidden">
                <div className="border-b border-black/6 px-6 py-5">
                  <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.42em] text-mist">Booking flow</p>
                      <h2 className="mt-2 text-3xl font-semibold tracking-[-0.05em] text-ink">
                        Booking with {activeDoctor.name}
                      </h2>
                      <p className="mt-1 text-sm text-ink/58">{activeDoctor.specialty}</p>
                    </div>
                    <button
                      type="button"
                      onClick={resetBooking}
                      className="rounded-full border border-black/8 px-4 py-2 text-sm text-ink/62 transition hover:bg-black/5"
                    >
                      Back to doctors
                    </button>
                  </div>
                </div>

                <div className="border-b border-black/6 px-6 py-5">
                  <StepIndicator current={step} />
                </div>

                <div className="px-6 py-6">
                  {step === 'service' ? (
                    <motion.div {...panelMotion} transition={{ duration: 0.22 }} className="space-y-6">
                      <div className="space-y-2">
                        <p className="text-xs uppercase tracking-[0.36em] text-mist">Step 1</p>
                        <h3 className="text-2xl font-semibold tracking-[-0.04em] text-ink">Select a service</h3>
                        <p className="text-sm text-ink/62">Pick the consultation that matches your need.</p>
                      </div>

                      {serviceCatalog.length > 0 ? (
                        <div className="grid gap-4 md:grid-cols-3">
                          {serviceCatalog.map((service) => {
                            const active = selectedService?.id === service.id;

                            return (
                              <button
                                key={service.id}
                                type="button"
                                onClick={() => setSelectedService(service)}
                                className={`rounded-[28px] border p-5 text-left transition-all ${
                                  active
                                    ? 'border-black bg-white shadow-[0_18px_42px_rgba(0,0,0,0.08)]'
                                    : 'border-black/8 bg-white/88 hover:-translate-y-0.5 hover:shadow-[0_18px_42px_rgba(0,0,0,0.06)]'
                                }`}
                              >
                                <p className="text-[11px] uppercase tracking-[0.3em] text-mist">{service.duration}</p>
                                <h4 className="mt-3 text-lg font-semibold text-ink">{service.name}</h4>
                                <p className="mt-2 text-sm leading-relaxed text-ink/62">{service.description}</p>
                                <p className="mt-5 text-sm font-medium text-ink">Rs. {service.price}</p>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <InlineNotice>No services are available yet. Add them in the admin services page first.</InlineNotice>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => setStep('details')}
                          disabled={!selectedService}
                          className="rounded-full bg-black px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#181818] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          Continue to details
                        </button>
                      </div>
                    </motion.div>
                  ) : null}

                  {step === 'details' ? (
                    <motion.form
                      {...panelMotion}
                      transition={{ duration: 0.22 }}
                      className="space-y-6"
                      onSubmit={(event) => event.preventDefault()}
                    >
                      <div className="space-y-2">
                        <p className="text-xs uppercase tracking-[0.36em] text-mist">Step 2</p>
                        <h3 className="text-2xl font-semibold tracking-[-0.04em] text-ink">Your details</h3>
                        <p className="text-sm text-ink/62">Add the essentials for the booking request.</p>
                      </div>

                      {submitError ? <InlineNotice>{submitError}</InlineNotice> : null}

                      <div className="grid gap-4 md:grid-cols-2">
                        <FormField
                          label="Full name"
                          value={details.name}
                          onChange={(value) => updateDetails('name', value)}
                          placeholder="Avery Morgan"
                          error={showErrors ? validationErrors.name : null}
                        />
                        <FormField
                          label="Phone"
                          value={details.phone}
                          onChange={(value) => updateDetails('phone', value)}
                          placeholder="+91 98765 43210"
                          error={showErrors ? validationErrors.phone : null}
                        />
                        <FormField
                          label="Email"
                          value={details.email}
                          onChange={(value) => updateDetails('email', value)}
                          placeholder="avery@email.com"
                          error={showErrors ? validationErrors.email : null}
                        />
                        <FormField
                          label="Age"
                          value={details.age}
                          onChange={(value) => updateDetails('age', value)}
                          placeholder="32"
                          error={showErrors ? validationErrors.age : null}
                          inputMode="numeric"
                        />
                      </div>

                      <FormField
                        label="Notes"
                        value={details.notes}
                        onChange={(value) => updateDetails('notes', value)}
                        placeholder="Share anything the doctor should know"
                        multiline
                      />

                      <div className="flex justify-between">
                        <button
                          type="button"
                          onClick={() => setStep('service')}
                          className="rounded-full border border-black/8 px-6 py-3 text-sm font-semibold text-ink transition hover:bg-black/5"
                        >
                          Back
                        </button>
                        <button
                          type="button"
                          onClick={continueToReview}
                          className="rounded-full bg-black px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#181818]"
                        >
                          Continue to review
                        </button>
                      </div>
                    </motion.form>
                  ) : null}

                  {step === 'review' && selectedService ? (
                    <motion.form {...panelMotion} transition={{ duration: 0.22 }} className="space-y-6" onSubmit={submitBooking}>
                      <div className="space-y-2">
                        <p className="text-xs uppercase tracking-[0.36em] text-mist">Step 3</p>
                        <h3 className="text-2xl font-semibold tracking-[-0.04em] text-ink">Review and submit</h3>
                        <p className="text-sm text-ink/62">Make sure everything looks right before you send it.</p>
                      </div>

                      <div className="grid gap-4 md:grid-cols-2">
                        <SummaryCard label="Doctor" title={activeDoctor.name} subtitle={activeDoctor.specialty} />
                        <SummaryCard label="Service" title={selectedService.name} subtitle={`${selectedService.duration} / Rs. ${selectedService.price}`} />
                      </div>

                      <div className="rounded-[28px] border border-black/8 bg-white/86 p-5">
                        <div className="grid gap-3 md:grid-cols-2">
                          <SummaryRow label="Name" value={details.name} />
                          <SummaryRow label="Phone" value={details.phone} />
                          <SummaryRow label="Email" value={details.email} />
                          <SummaryRow label="Age" value={details.age} />
                        </div>
                        <div className="mt-4 border-t border-black/6 pt-4">
                          <p className="text-xs uppercase tracking-[0.28em] text-mist">Notes</p>
                          <p className="mt-2 text-sm text-ink/66">{details.notes || 'None provided'}</p>
                        </div>
                      </div>

                      {submitError ? <InlineNotice>{submitError}</InlineNotice> : null}

                      <div className="flex justify-between">
                        <button
                          type="button"
                          onClick={() => setStep('details')}
                          className="rounded-full border border-black/8 px-6 py-3 text-sm font-semibold text-ink transition hover:bg-black/5"
                        >
                          Back
                        </button>
                        <button
                          type="submit"
                          disabled={submitState === 'loading'}
                          className="rounded-full bg-black px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#181818] disabled:cursor-not-allowed disabled:opacity-70"
                        >
                          {submitState === 'loading' ? 'Submitting...' : 'Submit booking'}
                        </button>
                      </div>
                    </motion.form>
                  ) : null}

                  {step === 'success' ? (
                    <SuccessState onReset={resetBooking} />
                  ) : null}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <AnimatePresence>
        {previewDoctor ? (
          <DoctorPreviewModal
            doctor={previewDoctor}
            onClose={() => setPreviewDoctor(null)}
            onBook={() => beginBooking(previewDoctor)}
          />
        ) : null}
      </AnimatePresence>

      <Footer />
    </main>
  );
}

const directoryGridMotion = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08
    }
  }
};

function doctorAvailability(slot?: string) {
  const value = String(slot ?? '').toLowerCase().trim();
  const unavailable = value.includes('unavailable') || value.includes('offline') || value.includes('not available');
  return {
    isAvailable: !unavailable,
    label: unavailable ? 'Unavailable' : 'Available'
  };
}



function StepIndicator({ current }: { current: BookingStep }) {
  const currentIndex = ['service', 'details', 'review', 'success'].indexOf(current);

  return (
    <div className="flex flex-wrap items-center gap-4">
      {[
        { id: 'service', label: 'Service' },
        { id: 'details', label: 'Details' },
        { id: 'review', label: 'Review' }
      ].map((item, index) => {
        const active = current === item.id;
        const complete = currentIndex > index;

        return (
          <div key={item.id} className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-full border text-sm font-semibold ${
                active || complete ? 'border-black bg-black text-white' : 'border-black/10 bg-white text-ink/35'
              }`}
            >
              {complete ? '✓' : index + 1}
            </div>
            <span className={`text-sm ${active || complete ? 'text-ink' : 'text-ink/35'}`}>{item.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function DoctorCardRedesigned({
  doctor,
  onPreview,
  onBook
}: {
  doctor: Doctor;
  onPreview: () => void;
  onBook: () => void;
}) {
  const isDefaultVector = doctor.image.endsWith('.svg') || doctor.image.startsWith('data:image/svg+xml');

  return (
    <motion.article
      initial={{ opacity: 0, y: 15 }}
      whileInView={{ opacity: 1, y: 0 }}
      whileHover={{ y: -4, scale: 1.018 }}
      whileTap={{ scale: 0.992 }}
      viewport={{ once: true, margin: "-20px" }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="group flex w-full max-w-[276px] flex-col cursor-pointer overflow-hidden rounded-[22px] border border-black/[0.06] bg-white shadow-[0_12px_28px_rgba(16,24,40,0.08)] transition-shadow duration-300 hover:shadow-[0_22px_42px_rgba(16,24,40,0.13)]"
      onClick={onPreview}
    >
      <div className="relative h-[216px] w-full overflow-hidden bg-black/5">
        <img
          src={doctor.image}
          alt={doctor.name}
          className={`absolute inset-0 h-full w-full transition-transform duration-700 ${isDefaultVector ? 'object-contain p-8' : 'object-cover object-top'} group-hover:scale-[1.03]`}
        />
      </div>

      <div className="flex flex-1 flex-col space-y-3.5 px-4 pb-4 pt-3.5">
        <div className="space-y-0.5">
          <h3 className="line-clamp-1 text-[1.03rem] font-semibold leading-tight tracking-[-0.02em] text-ink">{doctor.name}</h3>
          <p className="line-clamp-1 text-[11.5px] font-medium text-ink/52">{doctor.specialty}</p>
        </div>
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-4">
            <p className="shrink-0 text-[1.08rem] font-semibold text-ink">₹{doctor.price}</p>
            <p className="min-w-0 text-right text-[12px] font-medium leading-tight text-ink/52">{doctor.experience}</p>
          </div>
        </div>
        <div className="mt-auto flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onBook(); }}
            className="group/book relative flex h-[42px] flex-1 items-center justify-center gap-2 overflow-hidden rounded-full bg-black text-[13px] font-semibold text-white transition-colors hover:bg-[#161616]"
          >
            <span className="absolute inset-y-0 -left-10 w-8 rotate-12 bg-white/20 blur-sm transition-transform duration-700 group-hover/book:translate-x-[210px]" />
            <span className="relative z-10">Book</span>
            <span className="relative z-10 transition-transform duration-300 group-hover/book:translate-x-0.5">
              <ArrowRightIcon />
            </span>
          </button>

          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onPreview(); }}
            aria-label={`View ${doctor.name}`}
            title="Quick view"
            className="flex h-[42px] w-[42px] items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.025] text-ink/58 transition-colors hover:bg-black hover:text-white"
          >
            <EyeIcon />
          </button>
        </div>
      </div>
    </motion.article>
  );
}


function DoctorPreviewModal({
  doctor,
  onClose,
  onBook
}: {
  doctor: Doctor;
  onClose: () => void;
  onBook: () => void;
}) {
  const shouldReduceMotion = useReducedMotion();
  const isDefaultVector = doctor.image.endsWith('.svg') || doctor.image.startsWith('data:image/svg+xml');
  const availability = doctorAvailability(doctor.slot);

  // Prevent background scrolling while modal is open
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/42 px-0 backdrop-blur-[18px] sm:items-center sm:px-6"
      onClick={onClose}
    >
      <motion.div
        initial={shouldReduceMotion ? {} : { opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={shouldReduceMotion ? {} : { opacity: 0, y: 30 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative mx-auto flex max-h-[92vh] w-full origin-bottom flex-col overflow-hidden rounded-t-[32px] bg-white shadow-[0_34px_100px_rgba(0,0,0,0.30)] sm:max-h-[88vh] sm:max-w-[520px] sm:rounded-[34px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute left-1/2 top-3 z-20 h-1 w-11 -translate-x-1/2 rounded-full bg-black/14 sm:hidden" />

        <button
          onClick={onClose}
          aria-label="Close doctor profile"
          className="absolute right-4 top-4 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-white/86 text-ink/60 shadow-[0_8px_22px_rgba(0,0,0,0.10)] backdrop-blur-xl transition-colors hover:bg-white hover:text-ink"
        >
          <CloseIcon />
        </button>

        <div className="flex-1 overflow-y-auto overscroll-contain">
          <div className="px-5 pb-6 pt-8 sm:px-7 sm:pb-7 sm:pt-7">
            <div className="relative mx-auto max-w-[340px] overflow-hidden rounded-[30px] bg-[#f2f2f2] shadow-[0_22px_52px_rgba(0,0,0,0.10)]">
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_10%,rgba(255,255,255,0.95),rgba(255,255,255,0)_42%),linear-gradient(180deg,rgba(255,255,255,0.24),rgba(0,0,0,0.04))]" />
              <div className="relative mx-auto h-[250px] w-full sm:h-[278px]">
                <img
                  src={doctor.image}
                  alt={doctor.name}
                  className={`absolute inset-0 h-full w-full ${isDefaultVector ? 'object-contain p-8' : 'object-cover object-center'}`}
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/18 via-black/3 to-transparent" />
              </div>
            </div>

            <section className="mx-auto mt-6 max-w-[420px] text-center">
              <p className="text-[10px] font-semibold uppercase tracking-[0.26em] text-ink/28">Doctor Profile</p>
              <h2 className="mt-2 text-[30px] font-semibold leading-[1.02] tracking-[-0.04em] text-ink sm:text-[34px]">
                {doctor.name}
              </h2>
              <p className="mx-auto mt-2 max-w-[390px] text-[13px] font-medium leading-relaxed text-ink/56 sm:text-[14px]">
                {doctor.specialty}
              </p>
              <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-black/[0.035] px-3 py-2 text-[12px] font-semibold text-ink/62">
                <span className={`h-1.5 w-1.5 rounded-full ${availability.isAvailable ? 'bg-emerald-500' : 'bg-zinc-400'}`} />
                {availability.label}
              </span>
            </section>

            <section className="mx-auto mt-5 grid max-w-[420px] grid-cols-2 gap-2.5 rounded-[24px] bg-black/[0.025] p-2.5">
              <div className="rounded-[18px] bg-white px-4 py-3.5 shadow-[0_8px_24px_rgba(0,0,0,0.035)]">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ink/30">Fee</p>
                <p className="mt-2 text-[20px] font-semibold tracking-[-0.03em] text-ink">Rs. {doctor.price}</p>
              </div>
              <div className="rounded-[18px] bg-white px-4 py-3.5 shadow-[0_8px_24px_rgba(0,0,0,0.035)]">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ink/30">Experience</p>
                <p className="mt-2 line-clamp-1 text-[14px] font-semibold text-ink/70">{doctor.experience}</p>
              </div>
            </section>

            {doctor.topics && doctor.topics.length > 0 && (
              <section className="mx-auto mt-4 flex max-w-[420px] flex-wrap justify-center gap-2">
                {doctor.topics.slice(0, 3).map((topic) => (
                  <span key={topic} className="rounded-full bg-black/[0.035] px-3 py-1.5 text-[12px] font-medium text-ink/54">
                    {topic}
                  </span>
                ))}
              </section>
            )}

            {doctor.bio && (
              <section className="mx-auto mt-6 max-w-[420px] border-t border-black/[0.06] pt-5">
                <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-ink/30">About</p>
                <p className="whitespace-pre-wrap text-[14px] leading-[1.75] text-ink/70">
                  {doctor.bio}
                </p>
              </section>
            )}
          </div>
        </div>

        {/* STICKY CTA */}
        <div className="shrink-0 border-t border-black/[0.06] bg-white/96 px-5 py-4 backdrop-blur sm:px-7">
          <button
            onClick={onBook}
            className="group/book relative mx-auto flex h-[48px] w-full max-w-[320px] items-center justify-center gap-2 overflow-hidden rounded-full bg-black text-[14px] font-semibold text-white shadow-[0_12px_30px_rgba(0,0,0,0.18)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-[#161616] hover:shadow-[0_16px_34px_rgba(0,0,0,0.24)]"
          >
            <span className="absolute inset-y-0 -left-10 w-8 rotate-12 bg-white/20 blur-sm transition-transform duration-700 group-hover/book:translate-x-[680px]" />
            <span className="relative z-10">Book Appointment</span>
            <span className="relative z-10 transition-transform duration-300 group-hover/book:translate-x-0.5">
              <ArrowRightIcon />
            </span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

function FormField({
  label,
  value,
  onChange,
  placeholder,
  error,
  multiline,
  inputMode
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  error?: string | null;
  multiline?: boolean;
  inputMode?: InputHTMLAttributes<HTMLInputElement>['inputMode'];
}) {
  return (
    <div>
      <label className="text-xs uppercase tracking-[0.3em] text-mist">{label}</label>
      {multiline ? (
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={4}
          placeholder={placeholder}
          className="mt-2 w-full rounded-[20px] border border-black/8 bg-white px-4 py-3 text-sm text-ink placeholder:text-ink/30 focus:border-black/25 focus:outline-none"
        />
      ) : (
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          inputMode={inputMode}
          className="mt-2 w-full rounded-[20px] border border-black/8 bg-white px-4 py-3 text-sm text-ink placeholder:text-ink/30 focus:border-black/25 focus:outline-none"
        />
      )}
      {error ? <p className="mt-2 text-xs text-ink/55">{error}</p> : null}
    </div>
  );
}

function SummaryCard({ label, title, subtitle }: { label: string; title: string; subtitle: string }) {
  return (
    <div className="rounded-[24px] border border-black/8 bg-white p-5">
      <p className="text-xs uppercase tracking-[0.3em] text-mist">{label}</p>
      <p className="mt-3 text-lg font-semibold text-ink">{title}</p>
      <p className="mt-1 text-sm text-ink/65">{subtitle}</p>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[18px] bg-black/[0.02] px-4 py-3">
      <p className="text-xs uppercase tracking-[0.25em] text-mist">{label}</p>
      <p className="mt-2 text-sm font-medium text-ink">{value}</p>
    </div>
  );
}


function InlineNotice({ children }: { children: ReactNode }) {
  return <p className="rounded-[18px] bg-black/5 px-4 py-3 text-sm text-ink">{children}</p>;
}

function ArrowRightIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
      <circle cx="12" cy="12" r="2.5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18"></line>
      <line x1="6" y1="6" x2="18" y2="18"></line>
    </svg>
  );
}

function SuccessState({ onReset }: { onReset: () => void }) {
  const [countdown, setCountdown] = useState(5);

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          window.location.href = 'https://lyxaa.com';
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="space-y-8 text-center py-10"
    >
      <div className="relative mx-auto h-24 w-24">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', damping: 12, stiffness: 200, delay: 0.1 }}
          className="flex h-full w-full items-center justify-center rounded-full bg-black text-white shadow-2xl shadow-black/20"
        >
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </motion.div>
        <motion.div
          animate={{ scale: [1, 1.2, 1], opacity: [0.3, 0, 0.3] }}
          transition={{ duration: 2, repeat: Infinity }}
          className="absolute inset-0 rounded-full bg-black/10"
        />
      </div>

      <div className="space-y-3">
        <p className="text-xs font-black uppercase tracking-[0.4em] text-mist">Confirmed</p>
        <h3 className="text-4xl font-bold tracking-tight text-ink">Booking Successful</h3>
        <p className="mx-auto max-w-md text-[0.95rem] font-medium leading-relaxed text-ink/50">
          Your request has been received. Redirecting to home page in <span className="text-ink font-bold tabular-nums">{countdown}s</span>...
        </p>
      </div>

      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={onReset}
          className="rounded-full bg-black/5 px-8 py-4 text-xs font-black uppercase tracking-widest text-ink transition hover:bg-black/10"
        >
          Book another doctor
        </button>
      </div>
    </motion.div>
  );
}

function Footer() {
  const footerLinks = [
    { label: 'Home', href: 'https://lyxaa.com/' },
    { label: 'About', href: 'https://lyxaa.com/about' },
    { label: 'Blog', href: 'https://lyxaa.com/blog' },
    { label: 'Privacy', href: 'https://lyxaa.com/policies/privacy-policy' },
    { label: 'Terms', href: 'https://lyxaa.com/policies/terms-conditions' }
  ];

  return (
    <footer className="mt-20 border-t border-black/[0.05] bg-white pb-12 pt-12">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col items-center gap-8 text-center md:flex-row md:items-center md:justify-between md:text-left">
          <div>
            <img src="/logo.svg" alt="Lyxaa" className="mx-auto h-11 object-contain md:mx-0 sm:h-12" />
            <p className="mt-4 max-w-[330px] text-sm leading-relaxed text-ink/42">
              Doctor-led preventive healthcare booking for consultations, wellness programs, and specialist care.
            </p>
          </div>

          <div className="flex flex-col items-center gap-5 md:items-end">
            <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 md:justify-end" aria-label="Footer navigation">
              {footerLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="text-sm font-medium text-ink/48 transition-colors hover:text-ink"
                >
                  {link.label}
                </a>
              ))}
            </nav>
            <a 
              href="/admin/login" 
              className="inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-white px-4 py-2 text-xs font-semibold text-ink/72 shadow-sm transition-colors hover:bg-black hover:text-white"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <rect x="3" y="3" width="7" height="7"></rect>
                <rect x="14" y="3" width="7" height="7"></rect>
                <rect x="14" y="14" width="7" height="7"></rect>
                <rect x="3" y="14" width="7" height="7"></rect>
              </svg>
              Admin OS
            </a>
          </div>
        </div>

        <div className="mt-10 border-t border-black/[0.05] pt-6 text-center text-[10px] font-semibold uppercase tracking-[0.24em] text-ink/24">
          © 2026 LYXAA DIGITAL INSTRUMENTS. ALL RIGHTS RESERVED.
        </div>
      </div>
    </footer>
  );
}
