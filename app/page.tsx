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
  const [query, setQuery] = useState('');
  const [doctorCatalog, setDoctorCatalog] = useState<Doctor[]>([]);
  const [serviceCatalog, setServiceCatalog] = useState<Service[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [activeDoctor, setActiveDoctor] = useState<Doctor | null>(null);
  const [previewDoctor, setPreviewDoctor] = useState<Doctor | null>(null);
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [step, setStep] = useState<BookingStep>('service');
  const [details, setDetails] = useState<BookingDetails>(initialDetails);
  const [showErrors, setShowErrors] = useState(false);
  const [submitState, setSubmitState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [deliveryMode, setDeliveryMode] = useState<'emailjs' | 'formsubmit' | 'mailto' | null>(null);

  const [filterSpec, setFilterSpec] = useState<string | 'All'>('All');
  const [filterSort, setFilterSort] = useState<'price' | 'experience' | null>(null);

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

  const uniqueSpecialties = useMemo(() => {
     return Array.from(new Set(doctorCatalog.map(d => d.specialty))).filter(Boolean);
  }, [doctorCatalog]);

  const filteredDoctors = useMemo(() => {
    let result = doctorCatalog;

    const search = query.trim().toLowerCase();
    if (search) {
      result = result.filter((doctor) => {
        const haystack = [doctor.name, doctor.specialty, doctor.bio, doctor.experience, ...doctor.topics]
          .join(' ')
          .toLowerCase();

        return haystack.includes(search);
      });
    }

    if (filterSpec !== 'All') {
      result = result.filter(d => d.specialty === filterSpec);
    }

    if (filterSort === 'price') {
      result = [...result].sort((a,b) => (a.price || 0) - (b.price || 0));
    } else if (filterSort === 'experience') {
      result = [...result].sort((a,b) => {
        const vA = parseInt(a.experience) || 0;
        const vB = parseInt(b.experience) || 0;
        return vB - vA;
      });
    }

    return result;
  }, [doctorCatalog, query, filterSpec, filterSort]);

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

    // 2. Send email notification (optional — non-blocking)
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
      console.warn('Email notification failed (non-blocking):', emailError);
    }

    setSubmitState('idle');
    setStep('success');
  };

  return (
    <main className="min-h-screen overflow-hidden bg-white text-ink">
      <header className="relative z-10 border-b border-black/6 bg-white/72 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-8 lg:px-10">
          <div className="flex items-center">
            <img src="/logo.svg" alt="Lyxaa" className="h-9 object-contain" />
          </div>
        </div>
      </header>

      <section className="relative z-10 mx-auto max-w-[1400px] px-6 py-12 sm:px-8 lg:px-12">
        <AnimatePresence mode="wait">
          {!activeDoctor ? (
            <motion.div key="directory" {...panelMotion} transition={{ duration: 0.3 }} className="space-y-12">
              
              {/* SECTION 1 — HERO */}
              <div className="max-w-2xl space-y-4 text-left">
                <p className="text-[12px] font-bold uppercase tracking-[0.15em] text-ink/40">Provider Directory</p>
                <h1 className="text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
                  Find the right specialist.
                </h1>
                <p className="text-[16px] leading-[1.6] text-ink/50 max-w-lg">
                  Select a provider below to view qualifications, clinical focus, and session availability.
                </p>
              </div>

              {/* SECTION 2 — SEARCH */}
              <div className="mx-auto max-w-2xl">
                <div className="flex h-[64px] items-center gap-4 rounded-full bg-white px-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] transition-shadow duration-300 focus-within:shadow-[0_8px_30px_rgb(0,0,0,0.08)] border border-black/[0.04]">
                  <span className="text-ink/30">
                    <SearchIcon />
                  </span>
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search by doctor name or specialty"
                    className="w-full bg-transparent text-[16px] text-ink placeholder:text-ink/30 focus:outline-none"
                  />
                </div>
              </div>

              {/* SECTION 3 — FILTER BAR */}
              <div className="mx-auto w-full max-w-3xl overflow-x-auto no-scrollbar pb-2">
                <div className="flex items-center justify-start sm:justify-center gap-2 w-max mx-auto px-1 sm:px-4">
                   <button onClick={() => setFilterSpec('All')} className={`px-5 py-2.5 rounded-full text-[14px] font-medium transition-colors ${filterSpec === 'All' && !filterSort ? 'bg-black text-white' : 'bg-black/5 text-ink/60 hover:bg-black/10'}`}>All specialties</button>
                   {uniqueSpecialties.slice(0, 4).map(s => (
                     <button key={s} onClick={() => setFilterSpec(s)} className={`px-5 py-2.5 rounded-full text-[14px] font-medium transition-colors ${filterSpec === s ? 'bg-black text-white' : 'bg-black/5 text-ink/60 hover:bg-black/10'}`}>{s}</button>
                   ))}
                   <div className="w-px h-5 bg-black/10 mx-2" />
                   <button onClick={() => setFilterSort(filterSort === 'price' ? null : 'price')} className={`px-5 py-2.5 rounded-full text-[14px] font-medium transition-colors ${filterSort === 'price' ? 'bg-black text-white' : 'bg-black/5 text-ink/60 hover:bg-black/10'}`}>Price</button>
                   <button onClick={() => setFilterSort(filterSort === 'experience' ? null : 'experience')} className={`px-5 py-2.5 rounded-full text-[14px] font-medium transition-colors ${filterSort === 'experience' ? 'bg-black text-white' : 'bg-black/5 text-ink/60 hover:bg-black/10'}`}>Experience</button>
                </div>
              </div>

              {catalogLoading ? (
                <div className="px-6 py-16 text-center">
                  <p className="text-[15px] text-ink/40 font-medium animate-pulse">Loading doctors from database...</p>
                </div>
              ) : filteredDoctors.length > 0 ? (
                <motion.div
                  variants={directoryGridMotion}
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true, amount: 0.1 }}
                  className="mt-4 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3 mx-auto max-w-[960px] justify-items-center"
                >
                  {filteredDoctors.map((doctor) => (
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
                      : 'No doctors match that search yet.'}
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
  const [tagIndex, setTagIndex] = useState(0);

  useEffect(() => {
    if (!doctor.topics || doctor.topics.length <= 1) return;
    const interval = setInterval(() => {
      setTagIndex(prev => (prev + 1) % doctor.topics.length);
    }, 2000);
    return () => clearInterval(interval);
  }, [doctor.topics]);

  return (
    <motion.article
      initial={{ opacity: 0, y: 15 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-20px" }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="group flex w-full max-w-[260px] flex-col cursor-pointer transition-transform duration-300 hover:scale-[1.02]"
      onClick={onPreview}
    >
      {/* IMAGE (top) */}
      <div className="relative w-full overflow-hidden rounded-2xl bg-black/5" style={{ aspectRatio: '4/5' }}>
        <img
          src={doctor.image}
          alt={doctor.name}
          className={`absolute inset-0 h-full w-full ${isDefaultVector ? 'object-contain p-8' : 'object-cover object-top'}`}
        />
        {/* Subtle bottom gradient */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/80 via-black/10 to-transparent opacity-90" />
        
        {/* OVERLAY TEXT */}
        <div className="absolute inset-x-0 bottom-0 p-4">
          <h3 className="text-[17px] font-medium leading-tight text-white shadow-sm">{doctor.name}</h3>
          <p className="mt-0.5 text-[13px] text-white/80">{doctor.specialty}</p>
        </div>
      </div>

      {/* CONTENT BELOW */}
      <div className="mt-4 flex items-center justify-between px-1">
        <span className="text-[15px] font-semibold text-ink">₹{doctor.price}</span>
        <span className="text-[13px] font-medium text-ink/40">{doctor.experience}</span>
      </div>

      {/* HIGHLIGHT LINE (Rotating Tags) */}
      <div className="h-5 mt-2 px-1 overflow-hidden pointer-events-none w-full relative">
        <AnimatePresence mode="popLayout">
          {doctor.topics && doctor.topics.length > 0 ? (
            <motion.div
              key={tagIndex}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3 }}
              className="absolute inset-x-1 text-[12px] font-medium text-ink/50 truncate"
            >
               • {doctor.topics[tagIndex]}
            </motion.div>
          ) : (
            <div className="text-[12px] font-medium text-ink/30 truncate"> • Available</div>
          )}
        </AnimatePresence>
      </div>

      {/* PRIMARY CTA */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onBook(); }}
        className="mt-3 flex h-[40px] w-full items-center justify-center rounded-full bg-black text-[14px] font-medium text-white transition-opacity hover:opacity-90 active:scale-[0.98]"
      >
        Book
      </button>

      {/* SECONDARY CTA */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onPreview(); }}
        className="mt-3 block w-full text-center text-[12px] font-medium text-ink/40 transition-colors hover:text-ink/80 hover:underline"
      >
        Quick view
      </button>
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
      className="fixed inset-0 z-[100] flex justify-center items-end sm:items-center bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={shouldReduceMotion ? {} : { opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={shouldReduceMotion ? {} : { opacity: 0, y: 30 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex w-full sm:max-w-[420px] mx-auto flex-col overflow-hidden rounded-t-[24px] sm:rounded-[24px] bg-white shadow-2xl max-h-[90vh] sm:max-h-[85vh] origin-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Drag Indicator */}
        <div className="absolute top-3 left-1/2 -translate-x-1/2 h-1 w-12 rounded-full bg-black/15 sm:hidden z-20 pointer-events-none" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute right-4 top-4 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-black/20 text-white backdrop-blur-md transition-colors hover:bg-black/40"
        >
          <CloseIcon />
        </button>

        {/* SINGLE scroll container */}
        <div className="flex-1 overflow-y-auto overscroll-contain pb-6">
          
          {/* HERO IMAGE */}
          <div className="relative w-full shrink-0 bg-black/5" style={{ height: '45vh', maxHeight: '420px' }}>
            <img
              src={doctor.image}
              alt={doctor.name}
              className={`absolute inset-0 h-full w-full ${isDefaultVector ? 'object-contain p-10' : 'object-cover object-top'}`}
            />
            {/* Smooth gradient fade into content */}
            <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-white via-white/80 to-transparent pointer-events-none" />
          </div>

          {/* CONTENT BLOCK */}
          <div className="px-6 relative z-10 -mt-6">
            <h2 className="text-[26px] font-semibold text-ink">{doctor.name}</h2>
            <p className="mt-0.5 text-[15px] font-medium text-ink/50">{doctor.specialty}</p>

            {/* Meta Line */}
            <div className="mt-4 flex items-center space-x-2 text-[15px]">
              <span className="text-ink/60">{doctor.experience}</span>
              <span className="text-ink/30">•</span>
              <span className="font-semibold text-ink">₹{doctor.price}</span>
            </div>

            {/* TAGS (Animated Entry) */}
            {doctor.topics && doctor.topics.length > 0 && (
              <div className="mt-6 flex flex-wrap gap-2">
                {doctor.topics.map((t, i) => (
                  <motion.span 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: i * 0.05 }}
                    key={t} className="rounded-full bg-black/5 px-3 py-1.5 text-[13px] font-medium text-ink/70"
                  >
                    {t}
                  </motion.span>
                ))}
              </div>
            )}

            {/* DESCRIPTION */}
            {doctor.bio && (
              <div className="mt-8">
                <p className="text-[15px] leading-relaxed text-ink/80 whitespace-pre-wrap">
                  {doctor.bio}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* STICKY CTA */}
        <div className="shrink-0 bg-white p-5 pt-4">
          <button
            onClick={onBook}
            className="flex h-[48px] w-full items-center justify-center rounded-full bg-black text-[15px] font-medium text-white transition-transform duration-200 active:scale-[0.98] hover:opacity-90"
          >
            Book Appointment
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

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8" />
      <path d="M20 20L16.65 16.65" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}


function MetricBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[14px] bg-black/[0.025] px-3.5 py-2.5">
      <p className="text-[9px] font-medium uppercase tracking-[0.18em] text-ink/25">{label}</p>
      <p className="mt-1 text-[0.85rem] font-medium text-ink/70">{value}</p>
    </div>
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
  return (
    <footer className="mt-20 border-t border-black/[0.05] bg-white/40 pb-16 pt-16 backdrop-blur-sm">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col gap-10 md:flex-row md:items-start md:justify-between">
          <div className="flex flex-col items-center md:items-start">
            <img src="/logo.svg" alt="Lyxaa" className="h-10 object-contain" />
            <p className="mt-4 text-sm text-ink/40 max-w-[280px]">
              Premium medical booking platform. Built for minimalist performance.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6 md:justify-end">
            <a href="#" className="text-sm font-medium text-ink/50 transition hover:text-ink">Legal</a>
            <a href="#" className="text-sm font-medium text-ink/50 transition hover:text-ink">Privacy</a>
            <a href="#" className="text-sm font-medium text-ink/50 transition hover:text-ink">Support</a>
            <div className="h-4 w-px bg-ink/10" />
            <a 
              href="/admin/login" 
              className="flex items-center gap-2 rounded-full border border-black/[0.08] bg-white px-5 py-2 text-sm font-bold text-ink shadow-sm transition hover:bg-black hover:text-white"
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

        <div className="mt-12 text-center text-[10px] font-bold uppercase tracking-[0.3em] text-ink/20">
          © 2026 LYXAA DIGITAL INSTRUMENTS. ALL RIGHTS RESERVED.
        </div>
      </div>
    </footer>
  );
}
