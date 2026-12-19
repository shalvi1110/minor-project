import React, { useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  X,
  Send,
  Trash2,
  ExternalLink,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { sendChatMessage, clearChatSession } from '../api/client';
import { CATEGORY_COLORS, formatShortDay } from '../lib/risk';
import RiskBadge from './RiskBadge';

const SUGGESTED_PROMPTS = [
  'What is the heat risk in Ward 12?',
  'Show the 5-day forecast for Ward 12',
  'Which wards need attention tomorrow?',
  'Why is Ward 43 at high risk?',
  'What precautions should residents take?',
];

const WELCOME_MSG = {
  id: 'welcome',
  role: 'assistant',
  answer:
    'Hello! I am HeatWatch Assistant. Ask me about ward-level heat risk (Wards 01–48), 5-day forecasts, thermal drivers (UTCI, WBGT, Heat Index), or official heat-safety guidance.',
  intent: 'GENERAL_QUERY',
  sources: [],
  ward_data: {},
  forecast: [],
  comparison: [],
  recommendations: [],
  risk_category: null,
};

function makeSessionId() {
  return `hw-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}

function renderMarkdownLite(text) {
  const lines = String(text || '').split('\n');
  return lines.map((line, i) => {
    const html = line
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>');
    return (
      <span
        key={i}
        className="block leading-relaxed"
        dangerouslySetInnerHTML={{ __html: html || '&nbsp;' }}
      />
    );
  });
}

function RichMessageCards({ msg }) {
  const wd = msg.ward_data || {};
  const hasWardCard = wd && wd.ward_id && typeof wd.risk_score === 'number';
  const hasForecast = Array.isArray(msg.forecast) && msg.forecast.length > 0;
  const hasComparison = Array.isArray(msg.comparison) && msg.comparison.length > 0;
  const hasRecs = Array.isArray(msg.recommendations) && msg.recommendations.length > 0;
  const hasSources = Array.isArray(msg.sources) && msg.sources.length > 0;

  if (!hasWardCard && !hasForecast && !hasComparison && !hasRecs && !hasSources) {
    return null;
  }

  const chartData = hasForecast
    ? msg.forecast.map((d) => ({
        label: formatShortDay(d.date) || `D${d.lead_days + 1}`,
        score: Number(d.risk_score || 0),
        utci: Number(d.utci_max || 0),
      }))
    : [];

  return (
    <div className="mt-2.5 space-y-2.5">
      {hasWardCard && (
        <div className="rounded-control border border-river bg-panel p-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-heading font-semibold text-ink">
              Ward {wd.ward_id} · {wd.ward_name}
            </span>
            {wd.category && <RiskBadge category={wd.category} />}
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-2 tabular-nums text-[11px] text-slate">
            <div>
              Score <span className="font-semibold text-ink">{Number(wd.risk_score).toFixed(1)}</span>
            </div>
            <div>
              Tmax <span className="font-semibold text-ink">{Number(wd.tmax || 0).toFixed(1)}°C</span>
            </div>
            <div>
              UTCI <span className="font-semibold text-ink">{Number(wd.utci_max || 0).toFixed(1)}°C</span>
            </div>
          </div>
        </div>
      )}

      {hasForecast && (
        <div className="rounded-control border border-river bg-panel p-2.5">
          <div className="mb-1.5 text-[11px] font-medium text-slate">
            5-day risk trend
          </div>
          <div className="h-[100px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#8EA2AE' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#8EA2AE' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#101A21',
                    border: '1px solid #243642',
                    borderRadius: 8,
                    fontSize: 11,
                    color: '#E7EEF2',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="score"
                  stroke={CATEGORY_COLORS[msg.risk_category] || '#F4C84E'}
                  fill={CATEGORY_COLORS[msg.risk_category] || '#F4C84E'}
                  fillOpacity={0.22}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 grid grid-cols-5 gap-1 text-center text-[10px] tabular-nums">
            {msg.forecast.map((d) => (
              <div
                key={d.date}
                className="rounded border border-river/70 bg-raise px-1 py-1"
              >
                <div className="text-slate">{formatShortDay(d.date).split(' ')[0]}</div>
                <div className="font-semibold text-ink">{Math.round(d.risk_score)}</div>
                <div
                  className="text-[9px] font-medium"
                  style={{ color: CATEGORY_COLORS[d.category] || '#8EA2AE' }}
                >
                  {d.category}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {hasComparison && (
        <div className="overflow-x-auto rounded-control border border-river bg-panel">
          <table className="w-full text-left text-[11px]">
            <thead className="border-b border-river bg-raise text-slate">
              <tr>
                <th className="px-2 py-1.5 font-medium">Ward</th>
                <th className="px-2 py-1.5 font-medium text-right">Score</th>
                <th className="px-2 py-1.5 font-medium">Level</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-river/60">
              {msg.comparison.slice(0, 5).map((row) => (
                <tr key={row.ward_id}>
                  <td className="px-2 py-1.5 text-ink">
                    {row.ward_id} {row.ward_name}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums font-medium text-ink">
                    {Number(row.risk_score || 0).toFixed(1)}
                  </td>
                  <td className="px-2 py-1.5">
                    <RiskBadge category={row.category} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasRecs && (
        <div className="rounded-control border border-river bg-panel p-2.5 text-[11px]">
          <div className="mb-1 flex items-center gap-1.5 font-medium text-ink">
            <AlertTriangle size={12} strokeWidth={1.75} />
            Recommended actions
          </div>
          <ul className="list-disc space-y-0.5 pl-4 text-slate">
            {msg.recommendations.slice(0, 4).map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      {hasSources && (
        <div className="flex flex-wrap gap-1.5">
          {msg.sources.map((src, i) => (
            <span
              key={i}
              className="inline-flex items-center gap-1 rounded-full border border-river bg-panel px-2 py-0.5 text-[10px] text-slate"
            >
              {src.source_url ? (
                <a
                  href={src.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-ink"
                >
                  {src.document_name}
                  <ExternalLink size={10} />
                </a>
              ) : (
                src.document_name
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  const [sessionId, setSessionId] = useState(makeSessionId);
  const [messages, setMessages] = useState([WELCOME_MSG]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, open]);

  const submitQuery = async (text) => {
    const trimmed = (text || '').trim();
    if (!trimmed || loading) return;

    setError(null);
    setInput('');
    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      answer: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await sendChatMessage({
        message: trimmed,
        session_id: sessionId,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          ...res,
        },
      ]);
    } catch (err) {
      setError(err.message || 'Could not reach the HeatWatch Assistant.');
    } finally {
      setLoading(false);
    }
  };

  const handleClear = async () => {
    try {
      await clearChatSession(sessionId);
    } catch {
      // ignore if offline
    }
    setSessionId(makeSessionId());
    setMessages([WELCOME_MSG]);
    setError(null);
  };

  return (
    <div className="fixed bottom-16 right-4 z-50 md:bottom-5 md:right-5">
      {open ? (
        <section
          aria-label="HeatWatch AI Assistant"
          className="flex h-[min(600px,calc(100vh-110px))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-panel border border-river bg-panel shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-river bg-raise px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-river bg-panel text-ink">
                <Sparkles size={16} strokeWidth={1.75} />
              </span>
              <div>
                <h2 className="font-heading text-sm font-semibold text-ink">
                  HeatWatch Assistant
                </h2>
                <p className="text-[11px] text-slate">
                  Live ward data + official guidance
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleClear}
                title="Clear conversation"
                aria-label="Clear conversation"
                className="btn btn-quiet !p-2"
              >
                <Trash2 size={15} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close chat"
                aria-label="Close chat"
                className="btn btn-quiet !p-2"
              >
                <X size={16} strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 ${
                    msg.role === 'user'
                      ? 'rounded-br-sm bg-ink text-paper'
                      : 'rounded-bl-sm border border-river bg-raise text-ink'
                  }`}
                >
                  <div>{renderMarkdownLite(msg.answer)}</div>
                  {msg.role === 'assistant' && <RichMessageCards msg={msg} />}
                </div>
                {msg.role === 'assistant' && msg.timestamp && (
                  <span className="mt-1 px-1 text-[10px] text-slate">
                    Updated: {new Date(msg.timestamp).toLocaleString()}
                  </span>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 rounded-2xl rounded-bl-sm border border-river bg-raise px-3.5 py-2.5 text-slate w-fit">
                <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-ink" />
                <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-ink [animation-delay:120ms]" />
                <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-ink [animation-delay:240ms]" />
                <span className="text-[11px]">Checking live forecast…</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-control border border-risk-extreme/50 bg-risk-extreme/10 px-3 py-2 text-[11px] text-ink"
              >
                {error}
              </div>
            )}

            {messages.length <= 1 && !loading && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {SUGGESTED_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => submitQuery(q)}
                    className="rounded-full border border-river bg-panel px-2.5 py-1 text-[11px] text-slate transition-colors hover:border-slate hover:text-ink"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitQuery(input);
            }}
            className="flex items-center gap-2 border-t border-river bg-raise p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about a ward, forecast, or safety..."
              className="field min-w-0 flex-1 !py-2 text-xs"
              disabled={loading}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="btn btn-primary !p-2.5"
            >
              <Send size={15} strokeWidth={1.75} />
            </button>
          </form>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open HeatWatch Assistant"
          className="flex h-13 w-13 items-center justify-center rounded-full border border-river bg-ink p-3.5 text-paper shadow-xl transition-transform hover:scale-105 active:scale-95"
        >
          <MessageSquare size={22} strokeWidth={1.75} />
        </button>
      )}
    </div>
  );
}
