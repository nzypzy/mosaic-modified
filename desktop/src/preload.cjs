const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("mosaicDesktop", Object.freeze({
  onDisplayCaptureRequest: (listener) => {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on("mosaic:display-capture-request", handler);
    return () => ipcRenderer.removeListener("mosaic:display-capture-request", handler);
  },
  selectDisplayCaptureSource: (requestId, sourceId) => ipcRenderer.invoke("mosaic:display-capture-select", requestId, sourceId),
  openRecordingLocation: (fileName) => ipcRenderer.invoke("mosaic:open-recording-location", fileName),
  getWorkspaceSettings: () => ipcRenderer.invoke("mosaic:workspace-settings"),
  chooseWorkspaceFolder: () => ipcRenderer.invoke("mosaic:workspace-choose-folder"),
  openWorkspaceFolder: () => ipcRenderer.invoke("mosaic:open-workspace-folder"),
  openCredentialManager: () => ipcRenderer.invoke("mosaic:open-credential-manager"),
  saveSupabaseConfig: (config) => ipcRenderer.invoke("mosaic:supabase-config", config),
  saveApiKey: (provider, key) => ipcRenderer.invoke("mosaic:api-key-save", provider, key),
  importGroqTranscriptionKeys: () => ipcRenderer.invoke("mosaic:groq-transcription-import"),
  syncWorkspaceNow: () => ipcRenderer.invoke("mosaic:supabase-sync-now"),
  onSyncStatus: (listener) => {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on("mosaic:supabase-sync-status", handler);
    return () => ipcRenderer.removeListener("mosaic:supabase-sync-status", handler);
  },
  scheduleReminder: (input) => ipcRenderer.send("mosaic:reminder-schedule", input),
  respondToReminder: (action, seconds) => {
    if (action === "dismiss" || action === "snooze") ipcRenderer.send("mosaic:reminder-response", action, seconds);
  },
  minimizeReminderWindow: () => ipcRenderer.send("mosaic:reminder-window-minimize"),
  toggleReminderWindowMaximize: () => ipcRenderer.send("mosaic:reminder-window-toggle-maximize"),
  openNotebookFromReminder: () => ipcRenderer.send("mosaic:reminder-open-notebook"),
  updateReminderTask: (input) => ipcRenderer.invoke("mosaic:reminder-task-update", input),
  reorderReminderTasks: (taskIds) => ipcRenderer.invoke("mosaic:reminder-task-reorder", taskIds),
  onReminderWindowState: (listener) => {
    const handler = (_event, maximized) => listener(maximized);
    ipcRenderer.on("mosaic:reminder-window-state", handler);
    return () => ipcRenderer.removeListener("mosaic:reminder-window-state", handler);
  },
  getCodexStatus: () => ipcRenderer.invoke("mosaic:codex-status"),
  listCodexModels: () => ipcRenderer.invoke("mosaic:codex-list-models"),
  chooseCodexWorkspace: () => ipcRenderer.invoke("mosaic:codex-choose-workspace"),
  startCodexThread: () => ipcRenderer.invoke("mosaic:codex-start-thread"),
  listCodexThreads: () => ipcRenderer.invoke("mosaic:codex-list-threads"),
  resumeCodexThread: (threadId) => ipcRenderer.invoke("mosaic:codex-resume-thread", threadId),
  listCodexSkills: () => ipcRenderer.invoke("mosaic:codex-list-skills"),
  undoCodexCreatedAction: (action) => ipcRenderer.invoke("mosaic:codex-undo-created-action", action),
  sendCodexMessage: (prompt, model) => ipcRenderer.invoke("mosaic:codex-send", prompt, model),
  interruptCodexTurn: () => ipcRenderer.invoke("mosaic:codex-interrupt"),
  respondToCodexApproval: (id, accepted) => ipcRenderer.invoke("mosaic:codex-approval", id, accepted),
  openClaudeTerminal: (action) => ipcRenderer.invoke("mosaic:claude-open-terminal", action),
  signOutClaude: () => ipcRenderer.invoke("mosaic:claude-sign-out"),
  getClaudeUsage: () => ipcRenderer.invoke("mosaic:claude-usage"),
  refreshClaudeUsage: () => ipcRenderer.invoke("mosaic:claude-usage-refresh"),
  onClaudeUsage: (listener) => {
    const handler = (_event, limits) => listener(limits);
    ipcRenderer.on("mosaic:claude-usage-updated", handler);
    return () => ipcRenderer.removeListener("mosaic:claude-usage-updated", handler);
  },
  runClaudeStructured: (prompt, model, feature) => ipcRenderer.invoke("mosaic:claude-structured", prompt, model, feature),
  getUsageLog: () => ipcRenderer.invoke("mosaic:usage-log"),
  clearUsageLog: () => ipcRenderer.invoke("mosaic:usage-log-clear"),
  onUsageLog: (listener) => {
    const handler = (_event, entry) => listener(entry);
    ipcRenderer.on("mosaic:usage-log-updated", handler);
    return () => ipcRenderer.removeListener("mosaic:usage-log-updated", handler);
  },
  setNativeTheme: (preference) => ipcRenderer.invoke("mosaic:set-native-theme", preference),
  listLocalThemes: () => ipcRenderer.invoke("mosaic:list-local-themes"),
  importLocalTheme: () => ipcRenderer.invoke("mosaic:import-local-theme"),
  exportLocalTheme: (input) => ipcRenderer.invoke("mosaic:export-local-theme", input),
  openLocalThemesFolder: () => ipcRenderer.invoke("mosaic:open-local-themes-folder"),
  getEventReminderSettings: () => ipcRenderer.invoke("mosaic:event-reminder-settings"),
  saveEventReminderSettings: (value) => ipcRenderer.invoke("mosaic:event-reminder-save-settings", value),
  snoozeEventReminder: (reminder, choice) => ipcRenderer.invoke("mosaic:event-reminder-snooze", reminder, choice),
  getEventDigest: () => ipcRenderer.invoke("mosaic:event-reminder-digest"),
  onEventReminders: (listener) => {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on("mosaic:event-reminders", handler);
    return () => ipcRenderer.removeListener("mosaic:event-reminders", handler);
  },
  getClickUpStatus: () => ipcRenderer.invoke("mosaic:clickup-status"),
  getClickUpSnapshot: () => ipcRenderer.invoke("mosaic:clickup-snapshot"),
  saveClickUpToken: (token) => ipcRenderer.invoke("mosaic:clickup-save-token", token),
  removeClickUpToken: () => ipcRenderer.invoke("mosaic:clickup-remove-token"),
  addClickUpList: (input) => ipcRenderer.invoke("mosaic:clickup-add-list", input),
  removeClickUpList: (listId) => ipcRenderer.invoke("mosaic:clickup-remove-list", listId),
  setClickUpNotifyScope: (scope) => ipcRenderer.invoke("mosaic:clickup-set-notify-scope", scope),
  refreshClickUp: () => ipcRenderer.invoke("mosaic:clickup-refresh"),
  onClickUpUpdated: (listener) => {
    const handler = (_event, snapshot) => listener(snapshot);
    ipcRenderer.on("mosaic:clickup-updated", handler);
    return () => ipcRenderer.removeListener("mosaic:clickup-updated", handler);
  },
  onClickUpOpen: (listener) => {
    const handler = () => listener();
    ipcRenderer.on("mosaic:clickup-open", handler);
    return () => ipcRenderer.removeListener("mosaic:clickup-open", handler);
  },
  onCodexEvent: (listener) => {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on("mosaic:codex-event", handler);
    return () => ipcRenderer.removeListener("mosaic:codex-event", handler);
  },
  getUpdateState: () => ipcRenderer.invoke("mosaic:update-state"),
  checkForUpdates: () => ipcRenderer.invoke("mosaic:update-check"),
  installUpdate: () => ipcRenderer.invoke("mosaic:update-install"),
  onUpdateState: (listener) => {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on("mosaic:update-state", handler);
    return () => ipcRenderer.removeListener("mosaic:update-state", handler);
  },
}));
