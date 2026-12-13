import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import { subscribe } from '../lib/liveSocket';
import { useGmailConnected, useGmailFailing } from '../lib/useGmailConnected';
import { usePendingReviewCount } from '../lib/usePendingReviewCount';
import { importLoads } from '../lib/importLoads';
import { listInquiries } from '../api/inquiries';
import UsMap from '../map/UsMap';
import { setDimmed, setTheme } from '../map/mapStore';
import { FROM_ELSEWHERE } from '../ui/Sheet';
import Brand from './Brand';
import Island from './Island';
import NoticeStack from './NoticeStack';
import AccountPill from './AccountPill';
import CommandBar from './CommandBar';
import ImportDropzone from './ImportDropzone';
import SearchPalette from './SearchPalette';
import SettingsSheet, { SECTIONS } from './SettingsSheet';
import { useReminders, RemindersSheet } from './Reminders';
import { sendCommand } from '../lib/commands';
import { downloadWeeklyReport } from '../lib/weeklyReport';
import { bulkUpdateLoadStatus } from '../api/loads';
import { isTypingTarget } from '../lib/useHotkeys';
import { THEMES } from '../map/palettes';
import ShellContext from './ShellContext';
import { SettingsProvider, useSettings } from './SettingsContext';

const ALERT_FOR_MS = 8000;
const UNDO_FOR_MS = 9000;
const NOTICE_FOR_MS = 4500;
const WAIT_CHECK_MS = 60000;

// Short messages for the island, e.g. the result of an import. They stack:
// the newest shows in the island, earlier ones still running tuck in under
// it (NoticeStack). Each leaves on its own timer; one with Undo stays longer.
const MAX_NOTICES = 4;
let noticeSeq = 0;

function useNotice() {
  const [notices, setNotices] = useState([]);
  const timers = useRef(new Map());

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const dismiss = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setNotices((list) => list.filter((n) => n.id !== id));
  }, []);

  const show = useCallback(
    (next) => {
      if (!next) {
        // Closing the island's message closes the newest one.
        setNotices((list) => {
          const newest = list[list.length - 1];
          if (newest) {
            clearTimeout(timers.current.get(newest.id));
            timers.current.delete(newest.id);
          }
          return list.slice(0, -1);
        });
        return;
      }
      const id = ++noticeSeq;
      setNotices((list) => {
        const kept = [...list, { ...next, id }];
        for (const dropped of kept.slice(0, Math.max(0, kept.length - MAX_NOTICES))) {
          clearTimeout(timers.current.get(dropped.id));
          timers.current.delete(dropped.id);
        }
        return kept.slice(-MAX_NOTICES);
      });
      timers.current.set(id, setTimeout(() => dismiss(id), next.action ? UNDO_FOR_MS : NOTICE_FOR_MS));
    },
    [dismiss]
  );

  // Ctrl+Z runs the Undo of the newest notice that has one.
  const undoable = [...notices].reverse().find((n) => n.action);
  useEffect(() => {
    if (!undoable) return undefined;
    function onKey(event) {
      const typing = isTypingTarget(event.target);
      if (typing || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' || event.shiftKey) return;
      event.preventDefault();
      dismiss(undoable.id);
      undoable.action.onClick();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undoable, dismiss]);

  return [notices, show, dismiss];
}

function beep() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, audio.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.35);
    tone.connect(gain).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + 0.4);
  } catch {
    // No audio available; the visual alert is enough.
  }
}

// onClick runs when the notification is clicked: the window comes forward.
function notifyDesktop(title, body, onClick) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || !document.hidden) return;
  try {
    const notification = new Notification(title, { body });
    if (onClick) {
      notification.onclick = () => {
        window.focus();
        onClick();
        notification.close();
      };
    }
  } catch {
    // Some browsers only allow notifications from a service worker.
  }
}

// The newest inquiry to arrive over the live socket, for a few seconds,
// with the user's chosen sound and desktop notification.
function useIncomingInquiry(notifications, openInquiry) {
  const [inquiry, setInquiry] = useState(null);
  const timer = useRef(null);
  const prefs = useRef(notifications);
  prefs.current = notifications;
  const open = useRef(openInquiry);
  open.current = openInquiry;

  useEffect(() => {
    const unsubscribe = subscribe('inquiry:new', (incoming) => {
      clearTimeout(timer.current);
      setInquiry(incoming);
      timer.current = setTimeout(() => setInquiry(null), ALERT_FOR_MS);
      if (!prefs.current.newInquiry) return;
      if (prefs.current.sound) beep();
      notifyDesktop(`New inquiry from ${incoming?.from_address || 'a carrier'}`, incoming?.subject || '', () => {
        clearTimeout(timer.current);
        setInquiry(null);
        open.current(incoming);
      });
    });
    return () => {
      unsubscribe();
      clearTimeout(timer.current);
    };
  }, []);

  function dismiss() {
    clearTimeout(timer.current);
    setInquiry(null);
  }

  return [inquiry, dismiss];
}

// Checks once a minute whether the oldest waiting inquiry is past the
// reply-time target, and says so once per inquiry.
function useWaitingTooLong({ enabled, minutes, notify }) {
  const told = useRef(new Set());
  useEffect(() => {
    if (!enabled) return undefined;
    function check() {
      Promise.resolve(listInquiries('pending_review', { order: 'oldest', limit: 1 }))
        .then((queue) => {
          const oldest = Array.isArray(queue) ? queue[0] : null;
          if (!oldest || told.current.has(oldest.id)) return;
          const waited = (Date.now() - new Date(oldest.received_at).getTime()) / 60000;
          if (!(waited > minutes)) return;
          told.current.add(oldest.id);
          notify(Math.round(waited), oldest);
        })
        .catch(() => {});
    }
    const id = setInterval(check, WAIT_CHECK_MS);
    return () => clearInterval(id);
  }, [enabled, minutes, notify]);
}

function Shell({ username, onLogout, mapDimmed, onLoadsImported, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { settings, update } = useSettings();
  const gmailConnected = useGmailConnected();
  const gmailFailing = useGmailFailing();
  const pendingCount = usePendingReviewCount();
  const [incoming, dismissIncoming] = useIncomingInquiry(settings.notifications, (inquiry) => navigate(inquiry?.id ? `/inquiries/${inquiry.id}` : '/inquiries', { state: FROM_ELSEWHERE }));
  const [notices, showNotice, dismissNotice] = useNotice();
  const notice = notices.length ? notices[notices.length - 1] : null;
  const [noticesFanned, setNoticesFanned] = useState(false);
  const [searching, setSearching] = useState(false);
  const [showReminders, setShowReminders] = useState(false);
  const reminders = useReminders(showNotice);

  // What Ctrl K asked for.
  function runCommand(id) {
    setSearching(false);
    if (id.startsWith('go:')) {
      navigate(id.slice(3), { state: FROM_ELSEWHERE });
    } else if (id === 'report') {
      downloadWeeklyReport()
        .then((week) => showNotice({ tone: 'success', title: 'Weekly report downloaded', detail: `${week.booked} booked` }))
        .catch((err) => showNotice({ tone: 'error', title: err.message || 'Could not build the report' }));
    } else if (id === 'reminders') {
      setShowReminders(true);
    } else if (id === 'theme') {
      const index = THEMES.findIndex((t) => t.value === (settings.appearance.theme || 'nightline'));
      const next = THEMES[(index + 1) % THEMES.length];
      update({ appearance: { theme: next.value } });
      showNotice({ tone: 'success', title: `${next.label} colours` });
    } else {
      // A board action: open the board first if needed, then ask it.
      const onBoard = /^\/loads\/?$/.test(location.pathname);
      if (!onBoard) navigate('/loads');
      setTimeout(() => sendCommand(id), onBoard ? 0 : 350);
    }
  }
  const reduced = settings.appearance.motion === 'reduced';

  const handleImported = useCallback(
    (result, name) => {
      showNotice({ tone: 'success', title: `${name} imported`, detail: `${result.inserted} new · ${result.updated} updated` });
      onLoadsImported?.(result);
      const missing = result.missing || [];
      if (missing.length) {
        const ids = missing.map((load) => load.id);
        showNotice({
          tone: 'info',
          title: `${missing.length} active ${missing.length === 1 ? 'load is' : 'loads are'} not in this file`,
          detail: 'Covered elsewhere?',
          action: {
            label: 'Mark covered',
            onClick: () =>
              bulkUpdateLoadStatus(ids, 'covered')
                .then(() => showNotice({ tone: 'success', title: `${ids.length} marked covered`, action: { label: 'Undo', onClick: () => bulkUpdateLoadStatus(ids, 'active') } }))
                .catch((err) => showNotice({ tone: 'error', title: err.message || 'Could not mark them covered' })),
          },
        });
      }
    },
    [showNotice, onLoadsImported]
  );
  const handleImportError = useCallback((message) => showNotice({ tone: 'error', title: message }), [showNotice]);
  // A big file takes a few seconds: say it is on its way.
  const handleImportStage = useCallback(
    (stage, count) => {
      if (stage === 'uploading' && count > 150) showNotice({ tone: 'info', title: `Uploading ${count} loads…` });
    },
    [showNotice]
  );

  const shell = useMemo(
    () => ({
      notify: showNotice,
      importFile: (file) =>
        importLoads(file, { onStage: handleImportStage })
          .then((result) => handleImported(result, file.name))
          .catch((err) => handleImportError(err.message)),
    }),
    [showNotice, handleImported, handleImportError, handleImportStage]
  );

  const tooLong = useCallback(
    (waited, oldest) => {
      showNotice({ tone: 'error', title: `An inquiry has waited ${waited} min`, detail: 'Inquiries' });
      if (settings.notifications.sound) beep();
      notifyDesktop('An inquiry is waiting', `It has waited ${waited} minutes.`, () => navigate(oldest?.id ? `/inquiries/${oldest.id}` : '/inquiries', { state: FROM_ELSEWHERE }));
    },
    [showNotice, settings.notifications.sound, navigate]
  );
  useWaitingTooLong({ enabled: settings.notifications.waitingTooLong, minutes: settings.targets.replyMinutes, notify: tooLong });

  useEffect(() => {
    setDimmed(mapDimmed);
  }, [mapDimmed]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduced);
  }, [reduced]);

  // The colour theme recolours the page through CSS variables and the map
  // through its palette.
  const theme = settings.appearance.theme || 'nightline';
  useEffect(() => {
    if (theme === 'nightline') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    setTheme(theme);
    try {
      localStorage.setItem('bp.theme', theme);
    } catch {
      // private mode: the theme still applies, it just is not remembered early
    }
  }, [theme]);

  useEffect(() => {
    function onKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearching((open) => !open);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const settingsMatch = location.pathname.match(/^\/settings(?:\/([a-z]+))?/);
  const settingsSection = settingsMatch ? settingsMatch[1] || SECTIONS[0].key : null;
  const backTo = location.state?.from || '/loads';
  const displayName = settings.profile.displayName || username;

  return (
    <MotionConfig reducedMotion={reduced ? 'always' : 'user'}>
      <div className="relative min-h-screen overflow-x-clip bg-shell-bg text-shell-text">
        {settings.appearance.map && <UsMap />}
        <div className="grain" aria-hidden="true" />
        <header className="pointer-events-none fixed inset-x-0 top-0 z-40 grid h-[72px] grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 sm:px-9">
          <div className="pointer-events-auto justify-self-start">
            <Brand />
          </div>
          <div className="pointer-events-auto self-start pt-4">
            <div className="relative" onPointerEnter={() => setNoticesFanned(true)} onPointerLeave={() => setNoticesFanned(false)} onFocus={() => setNoticesFanned(true)} onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setNoticesFanned(false)}>
              <Island inquiry={incoming} onDismiss={dismissIncoming} onDismissNotice={() => notice && dismissNotice(notice.id)} notice={notice} pendingCount={pendingCount} gmailConnected={gmailConnected} gmailFailing={gmailFailing} />
              {!incoming && <NoticeStack notices={notices.slice(0, -1).reverse()} onDismiss={dismissNotice} fanned={noticesFanned} />}
            </div>
          </div>
          <div className="pointer-events-auto justify-self-end">
            <AccountPill
              username={displayName}
              onLogout={onLogout}
              onOpenSettings={() => navigate('/settings/targets', { state: { from: settingsSection ? backTo : location.pathname } })}
            />
          </div>
        </header>
        <ShellContext.Provider value={shell}>
          <div className="relative z-10 min-w-0 pt-[72px]">{children}</div>
        </ShellContext.Provider>
        <ImportDropzone onImported={handleImported} onError={handleImportError} onStage={handleImportStage} />
        <CommandBar pendingCount={pendingCount} gmailConnected={gmailConnected} onSearch={() => setSearching(true)} />
        <AnimatePresence>
          {searching && (
            <SearchPalette
              onNotify={showNotice}
              onClose={() => setSearching(false)}
              onCommand={runCommand}
              onGo={(to) => {
                setSearching(false);
                navigate(to, { state: FROM_ELSEWHERE });
              }}
            />
          )}
          {showReminders && (
            <RemindersSheet
              items={reminders.items}
              onClose={() => setShowReminders(false)}
              onChanged={reminders.refresh}
              onOpenLoad={(id) => {
                setShowReminders(false);
                navigate(`/loads/${id}`, { state: FROM_ELSEWHERE });
              }}
            />
          )}
          {settingsSection && (
            <SettingsSheet
              section={settingsSection}
              username={username}
              onSection={(key) => navigate(`/settings/${key}`, { replace: true, state: { from: backTo } })}
              onClose={() => navigate(backTo)}
              onLogout={onLogout}
            />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

// The frame every screen lives in: the map behind, brand / island / account
// along the top, the command bar along the bottom, and Settings and search
// over everything.
function AppShell(props) {
  return (
    <SettingsProvider>
      <Shell {...props} />
    </SettingsProvider>
  );
}

export default AppShell;
