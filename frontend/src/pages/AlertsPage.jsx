import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getAlerts,
  getRiskMap,
  draftAlert,
  approveAlert,
  sendAlert,
} from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDate, CATEGORY_ORDER, WARD_ZONES } from '../lib/risk';

const LANGUAGES = [
  { code: 'en', label: 'English', fontClass: 'font-sans' },
  { code: 'hi', label: 'हिन्दी', fontClass: 'font-devanagari' },
  { code: 'gu', label: 'ગુજરાતી', fontClass: 'font-gujarati' },
];

export default function AlertsPage() {
  const { user, isApprover, isAuthenticated } = useAuth();

  // Wards & Selection (Step 1)
  const [wards, setWards] = useState([]);
  const [selectedLevel, setSelectedLevel] = useState('High');
  const [selectedWardIds, setSelectedWardIds] = useState([]);
  const [loadingWards, setLoadingWards] = useState(true);

  // Preview & Draft (Step 2)
  const [selectedLang, setSelectedLang] = useState('en');
  const [selectedChannel, setSelectedChannel] = useState('whatsapp');
  const [previewMessages, setPreviewMessages] = useState({});
  const [creatingDraft, setCreatingDraft] = useState(false);

  // Review & Actions (Step 3)
  const [currentDraft, setCurrentDraft] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [dryRunNotice, setDryRunNotice] = useState(null);

  // Alert History Table
  const [alerts, setAlerts] = useState([]);
  const [loadingAlerts, setLoadingAlerts] = useState(true);
  const [alertsError, setAlertsError] = useState(null);

  // Load today's risk map for Step 1
  useEffect(() => {
    let isMounted = true;
    setLoadingWards(true);

    getRiskMap(0)
      .then((mapData) => {
        if (!isMounted) return;
        const features = mapData.features || [];
        const wardList = features.map((f) => ({
          ward_id: f.properties.ward_id,
          ward_name: f.properties.ward_name,
          category: f.properties.category,
          risk_score: f.properties.risk_score,
          zone: WARD_ZONES[f.properties.ward_id] || 'Unknown',
        }));
        setWards(wardList);

        // Pre-select wards at or above default level ('High')
        const minIdx = CATEGORY_ORDER.indexOf('High');
        const defaultIds = wardList
          .filter((w) => CATEGORY_ORDER.indexOf(w.category) >= minIdx)
          .map((w) => w.ward_id);
        setSelectedWardIds(defaultIds);

        setLoadingWards(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        setActionError(err.message || 'Could not load wards for selection.');
        setLoadingWards(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch alert history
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

  // When level dropdown changes in Step 1, update pre-selected wards
  const handleLevelChange = (newLevel) => {
    setSelectedLevel(newLevel);
    const minIdx = CATEGORY_ORDER.indexOf(newLevel);
    const preselected = wards
      .filter((w) => CATEGORY_ORDER.indexOf(w.category) >= minIdx)
      .map((w) => w.ward_id);
    setSelectedWardIds(preselected);
  };

  const handleSelectAll = () => {
    setSelectedWardIds(wards.map((w) => w.ward_id));
  };

  const handleClear = () => {
    setSelectedWardIds([]);
  };

  const handleToggleWard = (wardId) => {
    setSelectedWardIds((prev) =>
      prev.includes(wardId)
        ? prev.filter((id) => id !== wardId)
        : [...prev, wardId],
    );
  };

  // Helper to call draft endpoint and update state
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

      setPreviewMessages((prev) => ({
        ...prev,
        [langCode]: draft.message,
      }));
      setCurrentDraft(draft);
      refreshAlerts();
    } catch (err) {
      setActionError(err.message || 'Failed to create alert draft.');
    } finally {
      setCreatingDraft(false);
    }
  };

  // Step 2: Tab change
  const handleTabChange = (langCode) => {
    setSelectedLang(langCode);
    if (!previewMessages[langCode] && selectedWardIds.length > 0) {
      handleCreateOrPreviewDraft(langCode);
    }
  };

  // Step 3: Approve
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

  // Step 3: Send
  const handleSend = async () => {
    if (!currentDraft) return;
    setActionLoading(true);
    setActionError(null);
    setDryRunNotice(null);

    try {
      const updated = await sendAlert(currentDraft.id);
      setCurrentDraft(updated);

      if (!updated.provider_ref || updated.provider_ref.startsWith('dry-run')) {
        setDryRunNotice('Dry run: message was not sent.');
      }

      refreshAlerts();
    } catch (err) {
      setActionError(err.message || 'Failed to send alert.');
    } finally {
      setActionLoading(false);
    }
  };

  const activeLangConfig =
    LANGUAGES.find((l) => l.code === selectedLang) || LANGUAGES[0];
  const activeMessage = previewMessages[selectedLang] || currentDraft?.message;

  return (
    <div className="space-y-12 max-w-4xl">
      {/* Page Title */}
      <div>
        <h1 className="font-heading text-2xl font-bold text-ink">Alerts</h1>
        <p className="text-xs text-slate mt-0.5">
          Draft, approve, and send targeted heat-health advisories for Ahmedabad
          wards.
        </p>
      </div>

      {/* Global Action Error Banner */}
      {actionError && (
        <div className="p-3 border border-river text-xs text-risk-extreme bg-paper">
          {actionError}
        </div>
      )}

      {/* ========================================================================= */}
      {/* SECTION 1: CHOOSE */}
      {/* ========================================================================= */}
      <section className="space-y-4 pt-2 border-t border-river">
        <div className="flex items-baseline gap-2">
          <span className="font-heading text-lg font-bold text-ink">1.</span>
          <h2 className="font-heading text-lg font-bold text-ink">Choose</h2>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <label htmlFor="level-select" className="text-xs text-slate">
              Risk level
            </label>
            <select
              id="level-select"
              value={selectedLevel}
              onChange={(e) => handleLevelChange(e.target.value)}
              className="px-3 py-1.5 bg-paper border border-river rounded-control text-xs text-ink cursor-pointer"
            >
              <option value="Moderate">Moderate</option>
              <option value="High">High</option>
              <option value="Extreme">Extreme</option>
            </select>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={handleSelectAll}
              className="text-ink hover:underline"
            >
              Select all
            </button>
            <span className="text-river">|</span>
            <button
              type="button"
              onClick={handleClear}
              className="text-slate hover:text-ink hover:underline"
            >
              Clear
            </button>
          </div>

          <span className="text-xs text-ink font-medium ml-auto tabular-nums">
            {selectedWardIds.length} wards selected
          </span>
        </div>

        {/* Wards list with checkboxes */}
        {loadingWards ? (
          <div className="py-4 text-xs text-slate">Loading wards...</div>
        ) : (
          <div className="border border-river bg-paper max-h-56 overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 divide-y sm:divide-y-0 gap-x-4 p-3 text-xs">
              {wards.map((ward) => {
                const checked = selectedWardIds.includes(ward.ward_id);
                return (
                  <label
                    key={ward.ward_id}
                    className="flex items-center gap-2 py-1.5 px-2 hover:bg-river/20 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleWard(ward.ward_id)}
                      className="accent-ink rounded-none cursor-pointer"
                    />
                    <span className="font-medium text-ink truncate">
                      {ward.ward_name}
                    </span>
                    <span className="text-[11px] text-slate ml-auto shrink-0">
                      {ward.category}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* ========================================================================= */}
      {/* SECTION 2: PREVIEW */}
      {/* ========================================================================= */}
      <section className="space-y-4 pt-6 border-t border-river">
        <div className="flex items-baseline gap-2">
          <span className="font-heading text-lg font-bold text-ink">2.</span>
          <h2 className="font-heading text-lg font-bold text-ink">Preview</h2>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Language Tabs */}
          <div className="flex border-b border-river">
            {LANGUAGES.map((lang) => {
              const isActive = selectedLang === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleTabChange(lang.code)}
                  className={`px-4 py-2 text-xs transition-none border-b-2 -mb-px ${
                    isActive
                      ? 'border-ink text-ink font-medium'
                      : 'border-transparent text-slate hover:text-ink'
                  }`}
                >
                  {lang.label}
                </button>
              );
            })}
          </div>

          {/* Channel Select & Create Button */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="channel-select" className="text-xs text-slate">
                Channel
              </label>
              <select
                id="channel-select"
                value={selectedChannel}
                onChange={(e) => setSelectedChannel(e.target.value)}
                className="px-3 py-1.5 bg-paper border border-river rounded-control text-xs text-ink cursor-pointer"
              >
                <option value="whatsapp">whatsapp</option>
                <option value="sms">sms</option>
              </select>
            </div>

            <button
              type="button"
              disabled={creatingDraft || selectedWardIds.length === 0}
              onClick={() => handleCreateOrPreviewDraft(selectedLang)}
              className="py-1.5 px-4 bg-ink text-paper text-xs font-medium rounded-control hover:opacity-90 disabled:opacity-50 transition-none"
            >
              {creatingDraft ? 'Creating draft...' : 'Create draft'}
            </button>
          </div>
        </div>

        {/* Message preview container */}
        <div className="border border-river p-4 min-h-[100px] bg-paper">
          {activeMessage ? (
            <p
              className={`text-sm text-ink leading-relaxed whitespace-pre-wrap ${activeLangConfig.fontClass}`}
            >
              {activeMessage}
            </p>
          ) : (
            <p className="text-xs text-slate italic">
              Click &quot;Create draft&quot; or choose a language tab to preview
              advisory message.
            </p>
          )}
        </div>
      </section>

      {/* ========================================================================= */}
      {/* SECTION 3: REVIEW */}
      {/* ========================================================================= */}
      <section className="space-y-4 pt-6 border-t border-river">
        <div className="flex items-baseline gap-2">
          <span className="font-heading text-lg font-bold text-ink">3.</span>
          <h2 className="font-heading text-lg font-bold text-ink">Review</h2>
        </div>

        {currentDraft ? (
          <div className="border border-river p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-4">
                <span>
                  <span className="text-slate">Draft ID: </span>
                  <span className="font-medium text-ink tabular-nums">
                    #{currentDraft.id}
                  </span>
                </span>
                <span>
                  <span className="text-slate">Wards: </span>
                  <span className="font-medium text-ink tabular-nums">
                    {currentDraft.ward_ids?.length || 0}
                  </span>
                </span>
                <span>
                  <span className="text-slate">Channel: </span>
                  <span className="font-medium text-ink capitalize">
                    {currentDraft.channel}
                  </span>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate">Status:</span>
                <span className="border border-river px-2 py-0.5 text-xs text-ink">
                  {currentDraft.status}
                </span>
              </div>
            </div>

            {/* Action Buttons & Permissions */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              {isApprover ? (
                <>
                  <button
                    type="button"
                    disabled={
                      actionLoading || currentDraft.status !== 'draft'
                    }
                    onClick={handleApprove}
                    className="py-1.5 px-4 bg-ink text-paper text-xs font-medium rounded-control hover:opacity-90 disabled:opacity-40 transition-none"
                  >
                    {actionLoading && currentDraft.status === 'draft'
                      ? 'Approving...'
                      : 'Approve'}
                  </button>

                  <button
                    type="button"
                    disabled={
                      actionLoading || currentDraft.status !== 'approved'
                    }
                    onClick={handleSend}
                    className="py-1.5 px-4 bg-ink text-paper text-xs font-medium rounded-control hover:opacity-90 disabled:opacity-40 transition-none"
                  >
                    {actionLoading && currentDraft.status === 'approved'
                      ? 'Sending...'
                      : 'Send'}
                  </button>
                </>
              ) : (
                <div className="text-xs text-slate">
                  Only approvers can approve and send.
                  {!isAuthenticated && (
                    <span>
                      {' '}
                      <Link to="/login" className="text-ink hover:underline">
                        Sign in as approver
                      </Link>
                      .
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Dry run notice & disclaimer */}
            <div className="pt-2 text-[11px] text-slate space-y-1">
              <p>Note: DRY_RUN mode may be enabled on the server.</p>
              {dryRunNotice && (
                <p className="text-ink font-medium">{dryRunNotice}</p>
              )}
            </div>
          </div>
        ) : (
          <div className="py-4 text-xs text-slate">
            No draft currently selected. Create a draft in step 2 to review and
            dispatch.
          </div>
        )}
      </section>

      {/* ========================================================================= */}
      {/* ALERT HISTORY TABLE */}
      {/* ========================================================================= */}
      <section className="space-y-4 pt-8 border-t border-river">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-lg font-bold text-ink">
            Alert history
          </h2>
          <button
            type="button"
            onClick={refreshAlerts}
            className="text-xs text-slate hover:text-ink hover:underline"
          >
            Refresh
          </button>
        </div>

        {alertsError && (
          <div className="p-3 border border-river text-xs text-risk-extreme bg-paper">
            {alertsError}
          </div>
        )}

        {loadingAlerts ? (
          <div className="py-6 text-xs text-slate">Loading history...</div>
        ) : alerts.length === 0 ? (
          <div className="py-6 text-xs text-slate">
            No alert records found.
          </div>
        ) : (
          <div className="overflow-x-auto border-t border-river">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-river text-xs text-slate">
                  <th className="py-2.5 font-normal">ID</th>
                  <th className="py-2.5 font-normal">Created</th>
                  <th className="py-2.5 font-normal">Level</th>
                  <th className="py-2.5 font-normal text-right">
                    Wards (count)
                  </th>
                  <th className="py-2.5 font-normal">Language</th>
                  <th className="py-2.5 font-normal">Channel</th>
                  <th className="py-2.5 font-normal">Status</th>
                  <th className="py-2.5 font-normal">Created by</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((alert) => {
                  return (
                    <tr
                      key={alert.id}
                      className="border-b border-river text-sm text-ink hover:bg-river/10 transition-none"
                    >
                      <td className="py-2.5 tabular-nums text-slate">
                        #{alert.id}
                      </td>
                      <td className="py-2.5 text-xs text-slate">
                        <span className="tabular-nums">
                          {formatDate(alert.created_at)}
                        </span>
                      </td>
                      <td className="py-2.5 font-medium">{alert.category}</td>
                      <td className="py-2.5 text-right tabular-nums">
                        {alert.ward_ids?.length || 0}
                      </td>
                      <td className="py-2.5 text-xs text-slate">
                        {alert.language === 'en'
                          ? 'English'
                          : alert.language === 'hi'
                          ? 'Hindi'
                          : alert.language === 'gu'
                          ? 'Gujarati'
                          : alert.language}
                      </td>
                      <td className="py-2.5 text-xs text-slate capitalize">
                        {alert.channel}
                      </td>
                      <td className="py-2.5">
                        {/* Status text chip: 1px River border, square */}
                        {alert.status === 'draft' && (
                          <span className="border border-river text-slate text-xs px-2 py-0.5 inline-block">
                            draft
                          </span>
                        )}
                        {alert.status === 'approved' && (
                          <span className="border border-river text-ink text-xs px-2 py-0.5 inline-block">
                            approved
                          </span>
                        )}
                        {alert.status === 'sent' && (
                          <span className="border border-river bg-river text-ink text-xs px-2 py-0.5 inline-block">
                            sent
                          </span>
                        )}
                        {alert.status === 'failed' && (
                          <span className="border border-river text-risk-extreme text-xs px-2 py-0.5 inline-block">
                            failed
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-xs text-slate">
                        {alert.created_by || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

