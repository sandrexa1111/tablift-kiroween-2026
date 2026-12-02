import { EVENT_CAP, generateId, validateReport } from './src/schema.js';

const MAX_DURATION_MS = 15 * 60 * 1000;
const MAX_REPORTS = 20;
const popupUrl = chrome.runtime.getURL('popup.html');

let session;
let reports;
let queue = Promise.all([
  chrome.storage.session.get('tablift_capture'),
  chrome.storage.local.get('tablift_reports'),
]).then(([active, saved]) => {
  session = active.tablift_capture;
  try {
    const previous = saved.tablift_reports;
    const entries = typeof previous === 'string' ? JSON.parse(previous) : previous;
    reports = Array.isArray(entries)
      ? entries.map(validateReport).filter(result => result.ok).map(result => result.report).slice(-MAX_REPORTS)
      : [];
  } catch {
    reports = [];
  }
});

function run(operation) {
  const result = queue.then(operation);
  queue = result.catch(() => {});
  return result;
}

function badge(tabId, text) {
  return Promise.all([
    chrome.action.setBadgeText({ tabId, text }),
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#b51b28' }),
  ]).catch(() => {});
}

async function start() {
  const [tab] = await chrome.tabs.query({ currentWindow: true, active: true });
  if (!Number.isInteger(tab?.id) || !/^https?:\/\//.test(tab.url ?? '')) {
    return { ok: false, error: 'Open a web page over HTTP or HTTPS to capture a journey.' };
  }
  if (session) await stop();
  try {
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['src/content.js'],
    });
    if (!frame?.documentId) throw new Error('Missing document id');
    const capture = {
      tabId: tab.id,
      documentId: frame.documentId,
      sessionId: generateId(),
      startedAt: Date.now(),
      events: [],
    };
    const response = await chrome.tabs.sendMessage(tab.id, {
      type: 'TABLIFT_START',
      sessionId: capture.sessionId,
    }, { documentId: capture.documentId });
    if (!response?.ok) throw new Error('Document unavailable');
    session = capture;
    await chrome.storage.session.set({ tablift_capture: session });
    await badge(tab.id, 'REC');
    return { ok: true, sessionId: session.sessionId };
  } catch {
    await stop();
    return { ok: false, error: 'Chrome could not start capture on this document. Open the extension from the toolbar again.' };
  }
}

function append(candidate) {
  if (!session || session.events.length >= EVENT_CAP) return;
  const result = validateReport({
    schemaVersion: 1, id: session.sessionId, source: 'extension', events: [candidate],
  });
  const event = result.report?.events[0];
  if (!event || event.atMs > MAX_DURATION_MS + 1000) return;
  if (session.events.some(known => known.id === event.id)) return;
  session.events.push(event);
}

async function stop() {
  if (!session) return null;
  const { tabId, documentId, sessionId } = session;
  try {
    const response = await chrome.tabs.sendMessage(tabId, {
      type: 'TABLIFT_STOP', sessionId,
    }, { documentId });
    if (Array.isArray(response?.events)) response.events.slice(0, EVENT_CAP).forEach(append);
  } catch {
    // The document may have closed. The worker has stored events as they arrived.
  }
  const input = {
    schemaVersion: 1,
    id: sessionId,
    source: 'extension',
    events: session.events,
    ...(session.barrier ? { barrier: session.barrier } : {}),
  };
  const report = validateReport(input).report;
  if (report) {
    reports = [...reports.filter(item => item.id !== report.id), report].slice(-MAX_REPORTS);
    await chrome.storage.local.set({ tablift_reports: reports });
  }
  session = undefined;
  await chrome.storage.session.remove('tablift_capture');
  await badge(tabId, '');
  return report;
}

async function handlePopup(message) {
  switch (message.type) {
    case 'TABLIFT_CMD_START':
      return start();
    case 'TABLIFT_CMD_STOP': {
      const report = await stop();
      return report ? { ok: true, report } : { ok: false, error: 'There is no active recording.' };
    }
    case 'TABLIFT_CMD_STATUS':
      if (session && Date.now() - session.startedAt > MAX_DURATION_MS) await stop();
      return session
        ? { ok: true, capturing: true, sessionId: session.sessionId, eventCount: session.events.length, tabId: session.tabId }
        : { ok: true, capturing: false, eventCount: 0 };
    case 'TABLIFT_CMD_GET_REPORTS':
      return { ok: true, reports: reports.map(report => ({
        id: report.id, eventCount: report.events.length, hasBarrier: Boolean(report.barrier), source: report.source,
      })) };
    case 'TABLIFT_CMD_GET_REPORT': {
      const report = reports.find(item => item.id === message.id);
      return report ? { ok: true, report } : { ok: false, error: 'Report not found.' };
    }
    case 'TABLIFT_CMD_MARK_BARRIER': {
      const goal = typeof message.goal === 'string' ? message.goal.trim().slice(0, 500) : '';
      const reportId = message.reportId ?? session?.sessionId;
      const owner = session && reportId === session.sessionId ? session : reports.find(item => item.id === reportId);
      if (!owner || !goal) return { ok: false, error: 'Choose a report and describe the barrier.' };
      const last = owner.events.at(-1);
      owner.barrier = last ? { goal, eventId: last.id } : { goal };
      if (owner === session) await chrome.storage.session.set({ tablift_capture: session });
      else await chrome.storage.local.set({ tablift_reports: reports });
      return { ok: true };
    }
    case 'TABLIFT_CMD_CLEAR_REPORT':
      reports = reports.filter(item => item.id !== message.id);
      await chrome.storage.local.set({ tablift_reports: reports });
      return { ok: true };
    case 'TABLIFT_CMD_CLEAR_ALL':
      reports = [];
      await chrome.storage.local.remove('tablift_reports');
      return { ok: true };
    default:
      return { ok: false, error: 'Unsupported capture action.' };
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || typeof message?.type !== 'string') return;
  run(async () => {
    if (sender.url === popupUrl) return handlePopup(message);
    if (!session || sender.tab?.id !== session.tabId || sender.documentId !== session.documentId
      || sender.frameId !== 0 || message.sessionId !== session.sessionId) return { ok: false };
    if (message.type === 'TABLIFT_EVENT') {
      append(message.event);
      await chrome.storage.session.set({ tablift_capture: session });
      await badge(session.tabId, String(session.events.length));
    } else if (message.type === 'TABLIFT_STOPPED') {
      if (Array.isArray(message.events)) message.events.slice(0, EVENT_CAP).forEach(append);
      await stop();
    }
    return { ok: true };
  }).then(reply, () => reply({ ok: false, error: 'The capture could not be saved.' }));
  return true;
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  void run(async () => {
    if (session && tabId !== session.tabId) await stop();
  }).catch(() => {});
});

chrome.tabs.onRemoved.addListener(tabId => {
  void run(async () => {
    if (session?.tabId === tabId) await stop();
  }).catch(() => {});
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status !== 'loading') return;
  void run(async () => {
    if (session?.tabId === tabId) await stop();
  }).catch(() => {});
});
