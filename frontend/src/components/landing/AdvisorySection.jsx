import React, { useState } from 'react';
import { Check, Send } from 'lucide-react';
import SlidingTabs from '../SlidingTabs';
import HoldButton from '../HoldButton';
import Typewriter from './Typewriter';

// Illustrative text only. Real advisories are drafted by the server from
// templates in each language, for the wards an approver selects.
const SAMPLES = {
  en: {
    label: 'English',
    font: 'font-sans',
    text: 'Heat alert for your ward: very hot weather is expected. Stay indoors between 12 noon and 4 pm, drink water often, and check on elderly neighbours.',
  },
  hi: {
    label: 'हिन्दी',
    font: 'font-devanagari',
    text: 'आपके वार्ड के लिए गर्मी की चेतावनी: बहुत तेज़ गर्मी की संभावना है। दोपहर 12 से 4 बजे के बीच घर के अंदर रहें, बार-बार पानी पिएँ और बुज़ुर्ग पड़ोसियों का हाल पूछें।',
  },
  gu: {
    label: 'ગુજરાતી',
    font: 'font-gujarati',
    text: 'તમારા વૉર્ડ માટે ગરમીની ચેતવણી: ખૂબ ગરમ હવામાનની શક્યતા છે. બપોરે 12 થી 4 વાગ્યા વચ્ચે ઘરની અંદર રહો, વારંવાર પાણી પીઓ અને વડીલ પડોશીઓની ખબર પૂછો.',
  },
};

const LANG_TABS = Object.entries(SAMPLES).map(([value, s]) => ({
  value,
  label: s.label,
  className: s.font,
}));

function Step({ n, lit, title, children }) {
  return (
    <li className="relative flex gap-5 md:gap-7">
      <span
        className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border font-heading text-sm font-semibold transition-[background-color,border-color,color] duration-500 ${
          lit ? 'border-ink bg-ink text-paper' : 'border-river bg-panel text-slate'
        }`}
      >
        {lit ? <Check size={16} strokeWidth={2.5} /> : n}
      </span>
      <div
        className={`landing-card min-w-0 flex-1 p-5 transition-opacity duration-500 md:p-6 ${
          lit ? 'opacity-100' : 'opacity-50'
        }`}
      >
        <h3 className="font-heading text-xl font-semibold text-ink">{title}</h3>
        {children}
      </div>
    </li>
  );
}

export default function AdvisorySection({ sectionRef, lineRef, lit, pinned }) {
  const [lang, setLang] = useState('en');
  const [sent, setSent] = useState(false);
  const litCount = pinned ? lit : 3;
  const sample = SAMPLES[lang];

  return (
    <section
      ref={sectionRef}
      aria-labelledby="advisory-heading"
      className="relative py-28 md:py-40"
    >
      <div className="mx-auto max-w-[1280px] px-5 md:px-10">
        <div className="max-w-2xl">
          <h2
            id="advisory-heading"
            className="font-heading text-[clamp(2rem,4.6vw,3.4rem)] font-semibold leading-[1.02] tracking-tight text-ink"
          >
            From forecast to advisory, with a person in the loop.
          </h2>
          <p className="mt-5 text-base leading-relaxed text-slate">
            The system drafts. An approver decides. Nothing reaches residents until someone
            has read it and approved it.
          </p>
        </div>

        <ol className="relative mt-14 max-w-3xl space-y-6">
          {/* the line that fills as you scroll */}
          <span
            aria-hidden="true"
            className="absolute bottom-6 left-[19px] top-6 w-[2px] overflow-hidden rounded-full bg-river"
          >
            <span
              ref={lineRef}
              className="block h-full origin-top"
              style={{
                background: 'linear-gradient(180deg,#5BBFAE,#F4C84E 40%,#F28A3A 70%,#E23D55)',
                transform: pinned ? 'scaleY(0)' : 'scaleY(1)',
                willChange: 'transform',
              }}
            />
          </span>

          <Step n={1} lit={litCount >= 1} title="Forecast">
            <p className="mt-2 text-sm leading-relaxed text-slate">
              Every three hours the pipeline refreshes the five-day forecast. Wards that reach
              High or Extreme are flagged, and a draft advisory is prepared for them.
            </p>
          </Step>

          <Step n={2} lit={litCount >= 2} title="Review">
            <p className="mt-2 text-sm leading-relaxed text-slate">
              The draft is written in English, Hindi or Gujarati. An approver reads it and
              approves it. Example text:
            </p>
            <div className="mt-4">
              <SlidingTabs
                tabs={LANG_TABS}
                value={lang}
                onChange={setLang}
                ariaLabel="Example message language"
                size="sm"
              />
            </div>
            <div className="mt-4 rounded-2xl rounded-tl-sm border border-river bg-panel/80 p-4">
              <div className="mb-2 flex items-center justify-between text-[11px] text-slate">
                <span className="font-medium text-ink">HeatWatch advisory</span>
                <span>Example</span>
              </div>
              <p
                className={`min-h-[5.5rem] whitespace-pre-wrap text-sm leading-relaxed text-ink ${sample.font}`}
                aria-live="polite"
              >
                {litCount >= 2 ? (
                  <Typewriter key={lang} text={sample.text} />
                ) : (
                  <span className="text-slate">Waiting for review.</span>
                )}
              </p>
            </div>
          </Step>

          <Step n={3} lit={litCount >= 3} title="Send">
            <p className="mt-2 text-sm leading-relaxed text-slate">
              Sending is deliberate: the approver presses and holds. Try it below. This is a
              demonstration and sends nothing.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-4">
              <HoldButton
                onConfirm={() => setSent(true)}
                disabled={litCount < 3 || sent}
                idleLabel="Hold to send"
                icon={<Send size={15} strokeWidth={1.75} />}
              />
              {sent && (
                <span className="slide-down inline-flex items-center gap-2 text-xs text-ink">
                  <Check size={14} strokeWidth={2.5} className="text-risk-low" />
                  Demo sent. Nothing was delivered to anyone.
                  <button
                    type="button"
                    onClick={() => setSent(false)}
                    className="text-slate underline underline-offset-2 hover:text-ink"
                  >
                    Reset
                  </button>
                </span>
              )}
            </div>
          </Step>
        </ol>
      </div>
    </section>
  );
}
