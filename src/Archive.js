// Version 1.0.0
// Check for updates at https://github.com/HankAviator/archive-emails-are-read#update-or-stop

const INTERVAL_MINUTES = 1;

function install() {
  const state = PropertiesService.getUserProperties();
  if (!state.getProperty('historyId')) resetHistory();
  const previous = ScriptApp.getProjectTriggers()
    .filter(trigger => trigger.getHandlerFunction() === 'markArchivedRead');
  ScriptApp.newTrigger('markArchivedRead').timeBased().everyMinutes(INTERVAL_MINUTES).create();
  previous.forEach(trigger => ScriptApp.deleteTrigger(trigger));
}

// Run manually after an expired history ID (404). Skips the unobservable gap.
function resetHistory() {
  PropertiesService.getUserProperties().setProperty('historyId', Gmail.Users.getProfile('me').historyId);
}

function markArchivedRead() {
  const lock = LockService.getUserLock();
  if (!lock.tryLock(0)) return;
  try {
    const state = PropertiesService.getUserProperties();
    const startHistoryId = state.getProperty('historyId');
    if (!startHistoryId) throw new Error('Run install first.');

    const archived = new Set();
    let page;
    do {
      page = Gmail.Users.History.list('me', {
        startHistoryId, pageToken: page?.nextPageToken, maxResults: 500,
        historyTypes: ['labelRemoved'],
        fields: 'historyId,nextPageToken,history(labelsRemoved(message(id,labelIds),labelIds))'
      });
      for (const change of page.history || []) {
        for (const { message, labelIds } of change.labelsRemoved || []) {
          if (!labelIds.includes('INBOX')) continue;
          // History sometimes supplies only the message ID.
          if (!message.labelIds || message.labelIds.includes('UNREAD')) archived.add(message.id);
        }
      }
    } while (page.nextPageToken);

    if (archived.size) markMatches_(archived);
    // Commit only after every write succeeds. Replaying a failed run is safe.
    if (page.historyId !== startHistoryId) state.setProperty('historyId', page.historyId);
  } finally {
    lock.releaseLock();
  }
}

function markMatches_(archived) {
  // Check current state in pages instead of fetching each message individually.
  // Finish paging before changing the search results.
  const ids = [];
  let page;
  do {
    page = Gmail.Users.Messages.list('me', {
      q: 'is:unread -in:inbox -in:snoozed -in:drafts',
      pageToken: page?.nextPageToken, maxResults: 500,
      fields: 'nextPageToken,messages(id)'
    });
    for (const { id } of page.messages || []) {
      if (archived.delete(id)) ids.push(id);
    }
  } while (archived.size && page.nextPageToken);

  // A single modify costs 5 units. A batch costs 50 for up to 1,000 IDs.
  const change = { removeLabelIds: ['UNREAD'] };
  for (let i = 0; i < ids.length; i += 1000) {
    const chunk = ids.slice(i, i + 1000);
    if (chunk.length >= 10) Gmail.Users.Messages.batchModify({ ...change, ids: chunk }, 'me');
    else for (const id of chunk) Gmail.Users.Messages.modify(change, 'me', id, { fields: 'id' });
  }
}
