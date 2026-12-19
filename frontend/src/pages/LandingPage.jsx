import React, { useCallback, useEffect, useRef, useState } from 'react';
import useReducedMotion from '../hooks/useReducedMotion';
import ThermalField from '../components/landing/ThermalField';
import LandingTopBar from '../components/landing/LandingTopBar';
import Hero from '../components/landing/Hero';
import DaysSection from '../components/landing/DaysSection';
import WardFocusSection from '../components/landing/WardFocusSection';
import AdvisorySection from '../components/landing/AdvisorySection';
import TrySection from '../components/landing/TrySection';
import FinalCta from '../components/landing/FinalCta';
import useLandingData from '../components/landing/useLandingData';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * Landing page. One thermal canvas sits behind everything; a single
 * scroll handler turns scroll position into a few discrete states
 * (which day, which ward is in focus, how far the advisory flow has got),
 * so React only re-renders when one of those actually changes.
 */
export default function LandingPage() {
  const { summary, grid, topWard } = useLandingData();
  const reduced = useReducedMotion();
  const pinned = !reduced;

  const daysRef = useRef(null);
  const focusRef = useRef(null);
  const howRef = useRef(null);
  const howLineRef = useRef(null);

  const [scrolled, setScrolled] = useState(false);
  const [dayState, setDayState] = useState(0);
  const [daysActive, setDaysActive] = useState(false);
  const [focusActive, setFocusActive] = useState(false);
  const [focusStage, setFocusStage] = useState(0);
  const [howLit, setHowLit] = useState(0);

  useEffect(() => {
    document.title = 'HeatWatch Ahmedabad: five-day heat risk for every ward';
  }, []);

  useEffect(() => {
    let raf = 0;

    const measure = () => {
      raf = 0;
      const vh = window.innerHeight;
      setScrolled(window.scrollY > 24);
      if (!pinned) return;

      const pinnedProgress = (el) => {
        const r = el.getBoundingClientRect();
        const total = r.height - vh;
        return {
          p: total > 0 ? clamp(-r.top / total, 0, 1) : 0,
          active: r.top < vh * 0.5 && r.bottom > vh * 0.5,
        };
      };

      if (daysRef.current) {
        const { p, active } = pinnedProgress(daysRef.current);
        setDaysActive(active);
        setDayState(Math.min(4, Math.floor(p * 5)));
      }

      if (focusRef.current) {
        const { p, active } = pinnedProgress(focusRef.current);
        setFocusActive(active);
        setFocusStage(Math.min(4, Math.floor(p * 5)));
      }

      if (howRef.current) {
        const r = howRef.current.getBoundingClientRect();
        const p = clamp((vh * 0.72 - r.top) / (r.height * 0.85), 0, 1);
        if (howLineRef.current) howLineRef.current.style.transform = `scaleY(${p})`;
        setHowLit(p >= 0.78 ? 3 : p >= 0.42 ? 2 : p >= 0.08 ? 1 : 0);
      }
    };

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [pinned]);

  // Clicking a day scrolls to that day's slice of the pinned section
  const handleDayChange = useCallback(
    (i) => {
      if (!pinned || !daysRef.current) {
        setDayState(i);
        return;
      }
      const el = daysRef.current;
      const total = el.offsetHeight - window.innerHeight;
      const top = window.scrollY + el.getBoundingClientRect().top + ((i + 0.5) / 5) * total;
      window.scrollTo({ top, behavior: 'smooth' });
    },
    [pinned],
  );

  const topSummary = summary?.top_wards?.[0] || null;
  const fieldDay = pinned ? (daysActive ? dayState : 0) : dayState;
  const focusId = pinned && focusActive && topSummary ? topSummary.ward_id : null;

  return (
    <div className="relative min-h-screen bg-paper text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
      >
        Skip to content
      </a>

      <ThermalField grid={grid} day={fieldDay} focusId={focusId} />
      <div className="landing-vignette" aria-hidden="true" />
      <div className="landing-grain" aria-hidden="true" />

      <LandingTopBar scrolled={scrolled} />

      <main id="main" className="relative z-10">
        <Hero summary={summary} />
        <DaysSection
          sectionRef={daysRef}
          pinned={pinned}
          day={dayState}
          onDayChange={handleDayChange}
          summary={summary}
          grid={grid}
        />
        <WardFocusSection
          sectionRef={focusRef}
          pinned={pinned}
          stage={focusStage}
          top={topSummary}
          detail={topWard}
        />
        <AdvisorySection sectionRef={howRef} lineRef={howLineRef} lit={howLit} pinned={pinned} />
        <TrySection top={topSummary} />
        <FinalCta />
      </main>
    </div>
  );
}
