'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import {
  ArrowRight,
  BatteryCharging,
  CheckCircle2,
  CircleHelp,
  Clock3,
  CreditCard,
  MessageCircle,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';

const featureItems = [
  {
    title: 'Instant Rentals',
    description:
      'Find nearby stations, reserve a charged power bank, and unlock in seconds between classes.',
    icon: BatteryCharging,
  },
  {
    title: 'Wallet Funding',
    description:
      'Top up your wallet once and use it across every rental, extension, and late-night emergency charge.',
    icon: Wallet,
  },
  {
    title: 'Access Card System',
    description:
      'Tap your campus access card to verify identity and start rentals without manual check-ins.',
    icon: CreditCard,
  },
  {
    title: 'Easy Returns',
    description:
      'Return at Darcbugs offices or partner kiosks with clear due-time reminders before penalties apply.',
    icon: CheckCircle2,
  },
  {
    title: 'Live Tracking',
    description:
      'See each rental status from active usage to due return time with clear reminders.',
    icon: Clock3,
  },
  {
    title: 'Installable PWA',
    description:
      'Add Darcbugs to your phone home screen for an app-like experience and fast access.',
    icon: Smartphone,
  },
];

const steps = [
  {
    title: 'Create Student Account',
    description:
      'Complete student registration once with your school details, hosted identity verification, and 4-digit access card PIN.',
  },
  {
    title: 'Fund Your Wallet',
    description:
      'Add funds once, then rent with one tap. No repeated payment friction when your battery is low.',
  },
  {
    title: 'Unlock With Access Card',
    description:
      'Tap your card at a Darcbugs kiosk, then enter your 4-digit PIN to collect your power bank.',
  },
  {
    title: 'Return On Time',
    description:
      'Return at any supported Darcbugs office or kiosk before due time to avoid penalty charges.',
  },
];

const faqs = [
  {
    question: 'How long can I keep a power bank?',
    answer:
      'Standard rentals run for 6 hours, with low-cost extension windows available directly from your dashboard.',
  },
  {
    question: 'What if I forget to return before class ends?',
    answer:
      'You will receive reminder alerts before due time, and you can request an extension from your phone in one tap.',
  },
  {
    question: 'Can I rent without my physical access card?',
    answer:
      'No. A physical Darcbugs access card tied to your registration ID is required for rentals.',
  },
  {
    question: 'Is iPhone home-screen support available?',
    answer:
      'Yes. Open Darcbugs in Safari, tap Share, then choose Add to Home Screen for an app-style launch.',
  },
];

export default function HomePage() {
  const { user } = useAuth();

  if (user) {
    return (
      <div className="relative min-h-screen overflow-hidden bg-[#f8f3ec] text-[#2a1d16]">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -left-24 top-14 h-64 w-64 rounded-full bg-[#7a4d30]/15 blur-3xl" />
          <div className="absolute -right-20 bottom-20 h-72 w-72 rounded-full bg-[#4a2f20]/10 blur-3xl" />
        </div>
        <div className="mx-auto flex min-h-screen max-w-5xl items-center px-4 py-16 sm:px-6 lg:px-8">
          <div className="w-full rounded-3xl border border-[#8d654c]/20 bg-white/80 p-8 shadow-[0_20px_70px_-30px_rgba(58,34,20,0.45)] backdrop-blur sm:p-12">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.24em] text-[#7a4d30]">
              Student Utility Platform
            </p>
            <h1 className="font-display text-4xl font-bold leading-tight sm:text-5xl">
              Welcome back to Darcbugs
            </h1>
            <p className="mt-4 max-w-2xl text-base text-[#5f4638] sm:text-lg">
              Your campus power network is ready. Open dashboard to manage active rentals, wallet balance, and returns.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button
                asChild
                size="lg"
                className="w-full gap-2 bg-[#3c271c] text-white hover:bg-[#2f1e15] sm:w-auto"
              >
                <Link href="/dashboard">
                  <span>Open Dashboard</span>
                  <ArrowRight className="h-5 w-5" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="w-full border-[#8d654c]/40 text-[#3c271c] hover:bg-[#f5ede4] sm:w-auto"
              >
                <Link href="/dashboard/power-bank-rentals">
                  New Rental
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#f8f3ec] text-[#2a1d16]">
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="animate-drift-slow absolute -left-16 top-10 h-64 w-64 rounded-full bg-[#6f452f]/15 blur-3xl" />
        <div className="animation-delay-150 animate-drift-slow absolute right-[-50px] top-1/3 h-72 w-72 rounded-full bg-[#3c271c]/10 blur-3xl" />
        <div className="animation-delay-300 animate-drift-slow absolute bottom-[-60px] left-1/3 h-80 w-80 rounded-full bg-[#9b755e]/12 blur-3xl" />
      </div>

      <header className="sticky top-0 z-30 border-b border-[#8d654c]/15 bg-[#f8f3ec]/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#3c271c] text-white shadow-sm">
              <BatteryCharging className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-lg font-semibold leading-none">Darcbugs</p>
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#7a4d30]">Campus Power</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <Button
              asChild
              variant="ghost"
              className="hidden text-[#3c271c] hover:bg-[#f3e9df] sm:inline-flex"
            >
              <Link href="/student-registration">
                Student Registration
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              className="text-[#3c271c] hover:bg-[#f3e9df]"
            >
              <Link href="/auth/login">
                Log In
              </Link>
            </Button>
            <Button asChild className="bg-[#3c271c] text-white hover:bg-[#2f1e15]">
              <Link href="/student-registration">
                Start Renting
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid w-full max-w-7xl gap-10 px-4 pb-14 pt-14 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-12 lg:px-8 lg:pt-20">
          <div className="animate-lift-in space-y-6">
            <p className="inline-flex items-center rounded-full border border-[#8d654c]/30 bg-white/70 px-4 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-[#6f452f]">
              Built For Students Who Move Fast
            </p>
            <h1 className="font-display text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl">
              Rent Power Banks Easily
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-[#5f4638] sm:text-lg">
              Darcbugs keeps students powered through classes, labs, and events with fast campus rentals, wallet-based checkout, and access-card verification.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button
                asChild
                size="lg"
                className="w-full gap-2 bg-[#3c271c] text-white hover:bg-[#2f1e15] sm:w-auto"
              >
              <Link href="/student-registration">
                  <span>Start Student Registration</span>
                  <ArrowRight className="h-5 w-5" />
              </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="w-full border-[#8d654c]/35 bg-white/60 text-[#3c271c] hover:bg-[#f2e9df] sm:w-auto"
              >
                <Link href="#how-it-works">
                  See How It Works
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="w-full border-[#8d654c]/35 bg-white/60 text-[#3c271c] hover:bg-[#f2e9df] sm:w-auto"
              >
                <Link href="/student-registration">
                  Student Registration
                </Link>
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
              {[
                { label: 'Average Unlock Time', value: '< 12 sec' },
                { label: 'Campus Pickup Points', value: '20+ hubs' },
                { label: 'Student Support', value: '7 days/week' },
              ].map((metric) => (
                <div
                  key={metric.label}
                  className="rounded-2xl border border-[#8d654c]/20 bg-white/70 p-4"
                >
                  <p className="text-sm text-[#6d5141]">{metric.label}</p>
                  <p className="mt-1 text-xl font-semibold text-[#2a1d16]">{metric.value}</p>
                </div>
              ))}
            </div>
          </div>

          <aside className="animate-lift-in animation-delay-150 rounded-3xl border border-[#8d654c]/20 bg-gradient-to-br from-[#3c271c] to-[#5b3927] p-6 text-white shadow-[0_30px_70px_-35px_rgba(34,20,13,0.75)] sm:p-8">
            <p className="text-xs uppercase tracking-[0.2em] text-[#f0d8c4]">Today On Campus</p>
            <h2 className="mt-2 font-display text-2xl font-semibold">Always-Charged Study Day</h2>
            <div className="mt-6 space-y-4">
              {[
                'Reserve before your first lecture',
                'Pick up near your faculty hub',
                'Return at any partner kiosk',
                'Get reminders before due time',
              ].map((item) => (
                <div key={item} className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 text-[#f3c69f]" />
                  <p className="text-sm text-[#f7e5d7]">{item}</p>
                </div>
              ))}
            </div>
            <div className="mt-8 rounded-2xl border border-white/20 bg-white/10 p-4">
              <p className="text-xs uppercase tracking-[0.16em] text-[#f3dcca]">Apple Friendly</p>
              <p className="mt-2 text-sm text-[#fff5ed]">
                Open in Safari and add Darcbugs to your home screen for a full-screen app experience.
              </p>
            </div>
          </aside>
        </section>

        <section className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
          <div className="mb-8 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7a4d30]">Features</p>
              <h2 className="font-display mt-2 text-3xl font-bold sm:text-4xl">Designed Like A Startup Utility Platform</h2>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {featureItems.map((feature) => {
              const Icon = feature.icon;
              return (
                <article
                  key={feature.title}
                  className="rounded-2xl border border-[#8d654c]/20 bg-white/80 p-6 shadow-[0_18px_40px_-32px_rgba(62,35,22,0.7)]"
                >
                  <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#3c271c] text-white">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-display text-xl font-semibold">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#5f4638]">{feature.description}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section id="how-it-works" className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
          <div className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7a4d30]">How It Works</p>
            <h2 className="font-display mt-2 text-3xl font-bold sm:text-4xl">Four Quick Steps To Stay Powered</h2>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {steps.map((step, index) => (
              <article key={step.title} className="rounded-2xl border border-[#8d654c]/20 bg-white/80 p-6">
                <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#3c271c] text-sm font-semibold text-white">
                  {index + 1}
                </div>
                <h3 className="font-display text-xl font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5f4638]">{step.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-7xl gap-6 px-4 pb-16 sm:px-6 lg:grid-cols-2 lg:px-8">
          <article className="rounded-3xl border border-[#8d654c]/20 bg-white p-7 shadow-[0_22px_50px_-30px_rgba(62,35,22,0.7)] sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7a4d30]">Wallet Funding</p>
            <h2 className="font-display mt-3 text-3xl font-semibold">Fast Top-Ups, Cleaner Rentals</h2>
            <p className="mt-3 text-sm leading-relaxed text-[#5f4638]">
              Keep your balance ready for high-demand hours. Wallet funding removes checkout delays and makes every rental tap-to-go.
            </p>
            <ul className="mt-5 space-y-3 text-sm text-[#4f392d]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 text-[#7a4d30]" />
                Instant balance updates after successful top-up
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 text-[#7a4d30]" />
                Auto-deduct rental fees with transparent receipts
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 text-[#7a4d30]" />
                Works for rentals, extensions, and priority support
              </li>
            </ul>
          </article>

          <article className="rounded-3xl border border-[#8d654c]/20 bg-gradient-to-br from-[#4a2f20] to-[#2f1d14] p-7 text-white shadow-[0_24px_60px_-35px_rgba(28,16,10,0.9)] sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f3dcca]">Access Card System</p>
            <h2 className="font-display mt-3 text-3xl font-semibold">Secure, Familiar Student Verification</h2>
            <p className="mt-3 text-sm leading-relaxed text-[#f9e8da]">
              Darcbugs links your rental profile to your access card so devices stay protected and account sharing is reduced.
            </p>
            <div className="mt-6 space-y-3 text-sm text-[#fceee3]">
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 text-[#f5caa4]" />
                Card-tap verification at pickup kiosks
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 text-[#f5caa4]" />
                Card scan succeeds first, then 4-digit PIN is required
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 text-[#f5caa4]" />
                Secure account link and activity history
              </div>
            </div>
          </article>
        </section>

        <section className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
          <article className="rounded-3xl border border-[#8d654c]/20 bg-white/90 p-7 sm:p-9">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7a4d30]">Returns And Reminders</p>
            <h2 className="font-display mt-2 text-3xl font-bold sm:text-4xl">Structured Rental Returns Without Guesswork</h2>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#5f4638] sm:text-base">
              Darcbugs keeps the rental cycle simple: collect, use, return, and stay informed before due time with clear status updates and wallet-backed charges.
            </p>
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-[#8d654c]/20 bg-[#f7f0e7] p-5">
                <CreditCard className="h-5 w-5 text-[#7a4d30]" />
                <h3 className="mt-3 font-display text-lg font-semibold">Card + PIN Release</h3>
                <p className="mt-2 text-sm text-[#5f4638]">Every rental is released only after card scan and 4-digit PIN confirmation.</p>
              </div>
              <div className="rounded-2xl border border-[#8d654c]/20 bg-[#f7f0e7] p-5">
                <Clock3 className="h-5 w-5 text-[#7a4d30]" />
                <h3 className="mt-3 font-display text-lg font-semibold">Due-Time Alerts</h3>
                <p className="mt-2 text-sm text-[#5f4638]">Receive reminders before overdue fees begin so you can return on time.</p>
              </div>
              <div className="rounded-2xl border border-[#8d654c]/20 bg-[#f7f0e7] p-5">
                <Wallet className="h-5 w-5 text-[#7a4d30]" />
                <h3 className="mt-3 font-display text-lg font-semibold">Transparent Charges</h3>
                <p className="mt-2 text-sm text-[#5f4638]">Wallet deductions, deposits, and penalties stay visible inside one structured dashboard.</p>
              </div>
            </div>
          </article>
        </section>

        <section className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
          <div className="mb-7">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7a4d30]">FAQ</p>
            <h2 className="font-display mt-2 text-3xl font-bold sm:text-4xl">Answers Students Ask Most</h2>
          </div>
          <div className="space-y-3">
            {faqs.map((item) => (
              <details
                key={item.question}
                className="group rounded-2xl border border-[#8d654c]/20 bg-white/85 p-5"
              >
                <summary className="flex cursor-pointer list-none items-start justify-between gap-4 text-left font-display text-lg font-semibold text-[#2a1d16]">
                  {item.question}
                  <CircleHelp className="h-5 w-5 flex-shrink-0 text-[#7a4d30] transition-transform duration-300 group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-[#5f4638]">{item.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto w-full max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
          <article className="rounded-3xl bg-[#2f1d14] p-7 text-white sm:p-10">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f3dcca]">Contact Support</p>
            <h2 className="font-display mt-3 text-3xl font-bold sm:text-4xl">Need Help Right Away?</h2>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#f9e8da] sm:text-base">
              Our student support team handles account checks, wallet issues, extension approvals, and kiosk troubleshooting every day.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Button
                asChild
                size="lg"
                className="w-full gap-2 bg-white text-[#2f1d14] hover:bg-[#f7eadf] sm:w-auto"
              >
                <a href="mailto:support@darcbugs.com">
                  <MessageCircle className="h-5 w-5" />
                  Email Support
                </a>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="w-full border-white/40 text-white hover:bg-white/10 sm:w-auto"
              >
                <a href="tel:+15551230000">
                  Call Support Line
                </a>
              </Button>
            </div>
          </article>
        </section>
      </main>

      <footer className="border-t border-[#8d654c]/20 bg-[#f4ece3]">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-8 text-sm text-[#5f4638] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>2026 Darcbugs. Campus power access for modern student life.</p>
          <p>PWA-ready and Apple Add to Home Screen friendly.</p>
        </div>
      </footer>
    </div>
  );
}
