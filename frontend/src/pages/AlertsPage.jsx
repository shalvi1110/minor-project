import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Send, Info } from 'lucide-react';
import {
  getAlerts,
  getRiskMap,
  draftAlert,
  approveAlert,
  sendAlert,
} from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDate, CATEGORY_ORDER, CATEGORY_COLORS, WARD_ZONES, hexA } from '../lib/risk';
import PageHeader from '../components/PageHeader';
import SlidingTabs from '../components/SlidingTabs';
import HoldButton from '../components/HoldButton';
import Skeleton from '../components/Skeleton';

const LANGUAGES = [
  { code: 'en', label: 'English', fontClass: 'font-sans' },
  { code: 'hi', label: 'हिन्दी', fontClass: 'font-devanagari' },
  { code: 'gu', label: 'ગુજરાતી', fontClass: 'font-gujarati' },
];

const LANGUAGE_NAMES = { en: 'English', hi: 'Hindi', gu: 'Gujarati' };

const LEVEL_TABS = [
  { value: 'Moderate', label: 'Moderate' },
  { value: 'High', label: 'High' },
  { value: 'Extreme', label: 'Extreme' },
];

const CHANNEL_TABS = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'sms', label: 'SMS' },
];

const STATUS_STYLE = {
  draft: { color: null, label: 'draft' },
  approved: { color: '#F4C84E', label: 'approved' },
  sent: { color: '#5BBFAE', label: 'sent' },
  failed: { color: '#E23D55', label: 'failed' },
};

function StatusChip({ status }) {
  const s = STATUS_STYLE[status] || { color: null, label: status };
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium text-ink transition-colors duration-300"
      style={{
        borderColor: s.color ? hexA(s.color, 0.55) : 'rgb(var(--river))',
        backgroundColor: s.color ? hexA(s.color, 0.14) : 'transparent',
      }}
    >
      <span
        className="inline-block h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: s.color || 'rgb(var(--slate))' }}
      />
      {s.label}
    </span>
  );
}

function StatusTrack({ status }) {
  const failed = status === 'failed';
  const labels = ['Draft', 'Approved', failed ? 'Failed' : 'Sent'];
  const order = ['draft', 'approved', 'sent'];
  const idx = failed ? 2 : Math.max(0, order.indexOf(status));
  return (
    <ol className="flex w-full max-w-md items-center" aria-label={`Status: ${status}`}>
      {labels.map((label, i) => {
        const done = i <= idx;
        const bad = failed && i === 2;
        return (
          <React.Fragment key={label}>
            <li className="flex flex-col items-center gap-1.5">
              <span
                className="flex h-8 w-8 items-center justify-center rounded-full border text-xs font-medium transition-[background-color,border-color,color] duration-500"
                style={{
                  backgroundColor: done ? (bad ? CATEGORY_COLORS.Extreme : 'rgb(var(--ink))') : 'transparent',
                  borderColor: done ? (bad ? CATEGORY_COLORS.Extreme : 'rgb(var(--ink))') : 'rgb(var(--river))',
                  color: done ? (bad ? '#fff' : 'rgb(var(--paper))') : 'rgb(var(--slate))',
                }}
              >
                {done && !bad ? <Check size={14} strokeWidth={2.5} /> : i + 1}
              </span>
              <span className={`text-xs ${done ? 'text-ink' : 'text-slate'}`}>{label}</span>
            </li>
            {i < labels.length - 1 && (
              <span className="relative mx-2 mb-5 h-[2px] flex-1 overflow-hidden rounded-full bg-river">
                <span
                  className="absolute inset-y-0 left-0 bg-ink transition-[width] duration-700 ease-emphasized"
                  style={{ width: i < idx ? '100%' : '0%' }}
                />
              </span>
            )}
          </React.Fragment>
        );
      })}
    </ol>
  );
}

function StepHeading({ n, title, hint, done }) {
  return (
    <div className="mb-5 flex items-start gap-4">
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border font-heading text-sm font-semibold transition-colors duration-300 ${
          done ? 'border-ink bg-ink text-paper' : 'border-river text-slate'
        }`}
      >
        {done ? <Check size={16} strokeWidth={2.5} /> : n}
      </span>
      <div>
        <h2 className="font-heading text-xl font-semibold text-ink">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-slate">{hint}</p>}
      </div>
    </div>
  );
}

export default function AlertsPage() {
  const { isApprover, isAuthenticated } = useAuth();

  const [wards, setWards] = useState([]);
  const [selectedLevel, setSelectedLevel] = useState('High');
  const [selectedWardIds, setSelectedWardIds] = useState([]);
  const [loadingWards, setLoadingWards] = useState(true);

  const [selectedLang, setSelectedLang] = useState('en');
  const [selectedChannel, setSelectedChannel] = useState('whatsapp');
  const [previewMessages, setPreviewMessages] = useState({});
  const [creatingDraft, setCreatingDraft] = useState(false);

  const [currentDraft, setCurrentDraft] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [dryRunNotice, setDryRunNotice] = useState(null);

  const [alerts, setAlerts] = useState([]);
  const [loadingAlerts, setLoadingAlerts] = useState(true);
  const [alertsError, setAlertsError] = useState(null);

  useEffect(() => {
    let mounted = true;
    setLoadingWards(true);
    getRiskMap(0)
      .then((mapData) => {
        if (!mounted) return;
        const wardList = (mapData.features || []).map((f) => ({
          ward_id: f.properties.ward_id,
          ward_name: f.properties.ward_name,
          category: f.properties.category,
          risk_score: f.properties.risk_score,
          zone: WARD_ZONES[f.properties.ward_id] || 'Unknown',
        }));
        setWards(wardList);
        const minIdx = CATEGORY_ORDER.indexOf('High');
        const highWards = wardList
          .filter((w) => CATEGORY_ORDER.indexOf(w.category) >= minIdx)
          .map((w) => w.ward_id);
        if (highWards.length > 0) {
          setSelectedWardIds(highWards);
        } else {
          const modIdx = CATEGORY_ORDER.indexOf('Moderate');
          const modWards = wardList
            .filter((w) => CATEGORY_ORDER.indexOf(w.category) >= modIdx)
            .map((w) => w.ward_id);
          if (modWards.length > 0) {
            setSelectedLevel('Moderate');
            setSelectedWardIds(modWards);
          } else {
            setSelectedWardIds([]);
          }
        }
        setLoadingWards(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setActionError(err.message || 'Could not load wards for selection.');
        setLoadingWards(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const refreshAlerts = () => {
    setLoadingAlerts(true);
    getAlerts()
      .then((data) => {
        setAlerts(data || []);
        setAlertsError(null);
        setLoadingAlerts(false);
      })
      .catch((err) => {
        setAlertsError(err.message || 'Could not load alert history.');
        setLoadingAlerts(false);
      });
  };

  useEffect(() => {
    refreshAlerts();
  }, []);

  const handleLevelChange = (newLevel) => {
    setSelectedLevel(newLevel);
    const minIdx = CATEGORY_ORDER.indexOf(newLevel);
    setSelectedWardIds(
      wards.filter((w) => CATEGORY_ORDER.indexOf(w.category) >= minIdx).map((w) => w.ward_id),
    );
  };

  const handleSelectAll = () => setSelectedWardIds(wards.map((w) => w.ward_id));
  const handleClear = () => setSelectedWardIds([]);
  const handleToggleWard = (wardId) =>
    setSelectedWardIds((prev) =>
      prev.includes(wardId) ? prev.filter((id) => id !== wardId) : [...prev, wardId],
    );

  const handleCreateOrPreviewDraft = async (langCode = selectedLang) => {
    if (selectedWardIds.length === 0) {
      setActionError('Select at least one ward to create an advisory draft.');
      return;
    }
    setActionError(null);
    setDryRunNotice(null);
    setCreatingDraft(true);
    try {
      const draft = await draftAlert({
        ward_ids: selectedWardIds,
        level: selectedLevel,
        language: langCode,
        channel: selectedChannel,
      });
      setPreviewMessages((prev) => ({ ...prev, [langCode]: draft.message }));
      setCurrentDraft(draft);
      refreshAlerts();
    } catch (err) {
      setActionError(err.message || 'Failed to create alert draft.');
    } finally {
      setCreatingDraft(false);
    }
  };

  const handleTabChange = (langCode) => {
    setSelectedLang(langCode);
    if (!previewMessages[langCode] && selectedWardIds.length > 0) {
      handleCreateOrPreviewDraft(langCode);
    }
  };

  const handleApprove = async () => {
    if (!currentDraft) return;
    setActionLoading(true);
    setActionError(null);
    setDryRunNotice(null);
    try {
      const updated = await approveAlert(currentDraft.id);
      setCurrentDraft(updated);
      refreshAlerts();
    } catch (err) {
      setActionError(err.message || 'Failed to approve alert.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSend = async () => {
    if (!currentDraft) return;
    setActionLoading(true);
    setActionError(null);
    setDryRunNotice(null);
    try {
      const updated = await sendAlert(currentDraft.id);
      setCurrentDraft(updated);
      if (!updated.provider_ref || updated.provider_ref.startsWith('dry-run')) {
        setDryRunNotice('Dry run: the message was not sent to anyone.');
      }
      refreshAlerts();
    } catch (err) {
      setActionError(err.message || 'Failed to send alert.');
    } finally {
      setActionLoading(false);
    }
  };

  const activeLangConfig = LANGUAGES.find((l) => l.code === selectedLang) || LANGUAGES[0];
  const activeMessage = previewMessages[selectedLang] || currentDraft?.message;
  const langTabs = LANGUAGES.map((l) => ({ value: l.code, label: l.label, className: l.fontClass }));

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Alerts"
        subtitle="Draft, review and send heat-health advisories. Every message waits for an approver before it goes out."
      />

      {actionError && (
        <div
          role="alert"
          className="slide-down mb-6 rounded-control border border-risk-extreme/50 bg-risk-extreme/10 p-3 text-xs text-ink"
        >
          {actionError}
        </div>
      )}

      {/* Step 1 */}
      <section className="panel mb-6 p-6 md:p-7">
        <StepHeading
          n={1}
          title="Choose wards"
          hint="Wards at or above the level you pick are selected for you. Adjust freely."
          done={selectedWardIds.length > 0}
        />

        <div className="mb-4 flex flex-wrap items-center gap-4">
          <SlidingTabs
            tabs={LEVEL_TABS}
            value={selectedLevel}
            onChange={handleLevelChange}
            ariaLabel="Minimum risk level"
            size="sm"
          />
          <div className="flex items-center gap-1 text-xs">
            <button type="button" onClick={handleSelectAll} className="btn btn-quiet !text-ink">
              Select all
            </button>
            <button type="button" onClick={handleClear} className="btn btn-quiet">
              Clear
            </button>
          </div>
          <span className="ml-auto text-xs text-slate">
            <span className="font-medium tabular-nums text-ink">{selectedWardIds.length}</span> wards selected
          </span>
        </div>

        {loadingWards ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4" aria-busy="true">
            {Array.from({ length: 12 }).map((_, i) => (
              <Skeleton key={i} className="h-11" />
            ))}
          </div>
        ) : (
          <div className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4">
            {wards.map((ward) => {
              const checked = selectedWardIds.includes(ward.ward_id);
              const color = CATEGORY_COLORS[ward.category] || CATEGORY_COLORS.Low;
              return (
                <label key={ward.ward_id} className="relative cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggleWard(ward.ward_id)}
                    className="peer sr-only"
                  />
                  <span
                    className={`flex items-center gap-2 rounded-control border px-3 py-2.5 text-xs transition-[background-color,border-color,opacity] duration-200 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${
                      checked
                        ? 'border-ink bg-raise text-ink'
                        : 'border-river text-slate opacity-70 hover:opacity-100'
                    }`}
                  >
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">{ward.ward_name}</span>
                    <span className="shrink-0 tabular-nums text-[11px] text-slate">
                      {Math.round(ward.risk_score)}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </section>

      {/* Step 2 */}
      <section className="panel mb-6 p-6 md:p-7">
        <StepHeading
          n={2}
          title="Preview the message"
          hint="Pick a language and channel, then create a draft. Switching language creates a draft in that language."
          done={Boolean(activeMessage)}
        />

        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <SlidingTabs
            tabs={langTabs}
            value={selectedLang}
            onChange={handleTabChange}
            ariaLabel="Message language"
          />
          <div className="flex flex-wrap items-center gap-3">
            <SlidingTabs
              tabs={CHANNEL_TABS}
              value={selectedChannel}
              onChange={setSelectedChannel}
              ariaLabel="Channel"
              size="sm"
            />
            <button
              type="button"
              disabled={creatingDraft}
              onClick={() => handleCreateOrPreviewDraft(selectedLang)}
              className="btn btn-primary"
            >
              {creatingDraft ? 'Creating draft...' : 'Create draft'}
            </button>
          </div>
        </div>

        {!isAuthenticated && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-control border border-river bg-raise px-3.5 py-2.5 text-xs text-slate">
            <span>Sign in to create an advisory draft (e.g. approver / approver123).</span>
            <Link to="/login" className="font-medium text-ink hover:underline">
              Sign in
            </Link>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="mb-4 rounded-control border border-risk-extreme/50 bg-risk-extreme/10 px-3.5 py-2.5 text-xs text-ink"
          >
            {actionError}
          </div>
        )}

        <div className="rounded-panel border border-river bg-raise/60 p-5">
          {activeMessage ? (
            <div key={`${selectedLang}-${activeMessage.length}`} className="fade-in max-w-lg">
              <div className="rounded-2xl rounded-tl-sm border border-river bg-panel p-4 shadow-sm">
                <div className="mb-2 flex items-center justify-between text-[11px] text-slate">
                  <span className="font-medium text-ink">HeatWatch advisory</span>
                  <span className="capitalize">{selectedChannel}</span>
                </div>
                <p
                  className={`whitespace-pre-wrap text-sm leading-relaxed text-ink ${activeLangConfig.fontClass}`}
                >
                  {activeMessage}
                </p>
              </div>
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-slate">
              No preview yet. Create a draft to see exactly what residents will receive.
            </p>
          )}
        </div>
      </section>

      {/* Step 3 */}
      <section className="panel mb-10 p-6 md:p-7">
        <StepHeading
          n={3}
          title="Review and send"
          hint="An approver approves the draft, then holds the send button to confirm."
          done={currentDraft?.status === 'sent'}
        />

        {currentDraft ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-xs">
              <span>
                <span className="text-slate">Draft </span>
                <span className="font-medium tabular-nums text-ink">#{currentDraft.id}</span>
              </span>
              <span>
                <span className="text-slate">Wards </span>
                <span className="font-medium tabular-nums text-ink">
                  {currentDraft.ward_ids?.length || 0}
                </span>
              </span>
              <span>
                <span className="text-slate">Channel </span>
                <span className="font-medium capitalize text-ink">{currentDraft.channel}</span>
              </span>
              <StatusChip status={currentDraft.status} />
            </div>

            <StatusTrack status={currentDraft.status} />

            <div className="flex flex-wrap items-center gap-3">
              {isApprover ? (
                <>
                  <button
                    type="button"
                    disabled={actionLoading || currentDraft.status !== 'draft'}
                    onClick={handleApprove}
                    className="btn btn-primary"
                  >
                    {actionLoading && currentDraft.status === 'draft' ? 'Approving...' : 'Approve'}
                  </button>
                  <HoldButton
                    onConfirm={handleSend}
                    disabled={actionLoading || currentDraft.status !== 'approved'}
                    loading={actionLoading && currentDraft.status === 'approved'}
                    icon={<Send size={15} strokeWidth={1.75} />}
                    idleLabel="Hold to send"
                  />
                </>
              ) : (
                <p className="text-xs text-slate">
                  Only approvers can approve and send.
                  {!isAuthenticated && (
                    <>
                      {' '}
                      <Link to="/login" className="text-ink underline underline-offset-2">
                        Sign in as an approver
                      </Link>
                      .
                    </>
                  )}
                </p>
              )}
            </div>

            <div className="flex items-start gap-2 text-xs text-slate">
              <Info size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" />
              <div>
                <p>The server may be in dry-run mode, in which case nothing is delivered.</p>
                {dryRunNotice && (
                  <p className="slide-down mt-1 font-medium text-ink">{dryRunNotice}</p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="py-2 text-sm text-slate">
            No draft yet. Create one in step 2 and it will appear here for review.
          </p>
        )}
      </section>

      {/* History */}
      <section className="panel overflow-hidden">
        <div className="flex items-center justify-between px-6 pt-6 pb-4">
          <h2 className="font-heading text-lg font-semibold text-ink">Alert history</h2>
          <button type="button" onClick={refreshAlerts} className="btn btn-quiet">
            Refresh
          </button>
        </div>

        {alertsError && (
          <div className="mx-6 mb-4 rounded-control border border-risk-extreme/50 bg-risk-extreme/10 p-3 text-xs text-ink" role="alert">
            {alertsError}
          </div>
        )}

        {loadingAlerts ? (
          <div className="space-y-2 px-6 pb-6" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : alerts.length === 0 ? (
          <p className="px-6 pb-8 text-sm text-slate">
            No alerts yet. Drafts you create will be listed here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="border-y border-river bg-raise/60 text-xs text-slate">
                  <th className="px-4 py-3 font-normal">ID</th>
                  <th className="px-4 py-3 font-normal">Created</th>
                  <th className="px-4 py-3 font-normal">Level</th>
                  <th className="px-4 py-3 text-right font-normal">Wards</th>
                  <th className="px-4 py-3 font-normal">Language</th>
                  <th className="px-4 py-3 font-normal">Channel</th>
                  <th className="px-4 py-3 font-normal">Status</th>
                  <th className="px-4 py-3 font-normal">Created by</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((alert) => (
                  <tr
                    key={alert.id}
                    className="border-b border-river/70 text-sm text-ink transition-colors duration-150 last:border-b-0 hover:bg-raise"
                  >
                    <td className="px-4 py-3 tabular-nums text-slate">#{alert.id}</td>
                    <td className="px-4 py-3 text-xs tabular-nums text-slate">
                      {formatDate(alert.created_at)}
                    </td>
                    <td className="px-4 py-3 font-medium">{alert.category}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{alert.ward_ids?.length || 0}</td>
                    <td className="px-4 py-3 text-xs text-slate">
                      {LANGUAGE_NAMES[alert.language] || alert.language}
                    </td>
                    <td className="px-4 py-3 text-xs capitalize text-slate">{alert.channel}</td>
                    <td className="px-4 py-3">
                      <StatusChip status={alert.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate">{alert.created_by || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
