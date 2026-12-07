"use client";

const desktopMode = process.env.NEXT_PUBLIC_MOSAIC_DESKTOP === "1";

import { useState, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Stepper, Stage } from "@/features/notetaker/components/Stepper";
import { MeetingWorkspaceTabs, type MeetingWorkspaceTab } from "@/features/meetings/components/MeetingWorkspaceTabs";
import { MeetingActionItemsTable, MeetingDiscussionCard, MeetingSummaryEditor, useMeetingAssignees } from "@/features/meetings/components/MeetingWorkspaceContent";
import { StudioRecoveryBanner } from "@/features/notetaker/components/StudioRecoveryBanner";
import { useStudioRecorderContext } from "@/features/notetaker/components/StudioRecorderProvider";
import type { StudioNote, StudioDisplayMode } from "@/features/notetaker/types/studio";
import { clearSession } from "@/features/notetaker/lib/studioStorage";
import { 
  saveMeeting, 
  fetchMeetings,
  deleteMeeting,
  exportWord, 
  exportPdf,
  discoverClickUpLists,
  AudioTelemetry
} from "@/lib/api";
import { Sidebar, NavView } from "@/components/Sidebar";
import { AutoResizeTextarea } from "@/features/notetaker/components/AutoResizeTextarea";
import { Topbar } from "@/components/Topbar";
import { DesktopUpdateDialog, WorkbenchStatusBar } from "@/components/WorkbenchChrome";
import { useDesktopUpdater } from "@/hooks/useDesktopUpdater";
import { DashboardView } from "@/features/dashboard/pages/DashboardView";
import { UsageView } from "@/features/usage/pages/UsageView";
import { EventReminderCenter } from "@/features/calendar/components/EventReminderCenter";
import { FinalizeMeetingModal } from "@/features/meetings/components/FinalizeMeetingModal";
import { DiscoverTopicsModal } from "@/features/meetings/components/DiscoverTopicsModal";
import { EmailMeetingModal } from "@/features/meetings/components/EmailMeetingModal";
import { ArchivedMeeting, MeetingActionItem } from "@/features/meetings/types/meeting";
import { createActionFromDiscussion } from "@/features/meetings/lib/meetingArchive";
import { mergeMeetings } from "@/features/meetings/lib/meetingsData";
import { formatEchoDate } from "@/lib/dateUtils";
import type { DiscoveredTopicItem } from "@/features/meetings/lib/discoveredTopics";
import { navRouteForView, navViewForPath } from "@/lib/navRoutes";
import { clearBrowserPageCache, prefetchPageApis, useBrowserPageQuery } from "@/lib/browserPageCache";
import { useEchoAI } from "@/features/ask-echo/components/EchoAI";
import { 
  Upload, 
  X, 
  ChevronUp, 
  ChevronDown, 
  Plus, 
  FileText, 
  Download, 
  Loader2, 
  Sparkles, 
  MessageSquarePlus, 
  Edit3, 
  UserCheck, 
  ChevronRight,
  Mic,
  Square,
  Key,
  Save,
  Send,
  Maximize2,
  FileCheck,
  ArrowDownCircle,
  Users,
  CheckCircle,
  CheckCircle2,
  Clock,
  ListOrdered,
  RotateCcw,
  Lock,
  Search,
  Zap,
  Tag,
  MessageCircle,
  Copy,
  Check
} from "lucide-react";

const PanelLoading = () => <section role="status" aria-live="polite" className="mx-auto w-full max-w-7xl border border-slate-200 bg-[#FFFCFB] p-4 text-xs text-slate-500">Opening workspace…</section>;
const StudioPanel = dynamic(() => import("@/features/notetaker/components/StudioPanel").then((module) => module.StudioPanel), { loading: PanelLoading });
const UniversalEchoDrawer = dynamic(() => import("@/features/ask-echo/components/UniversalEchoDrawer").then((module) => module.UniversalEchoDrawer), { loading: PanelLoading });
const MeetingsView = dynamic(() => import("@/features/meetings/pages/MeetingsView").then((module) => module.MeetingsView), { loading: PanelLoading });
const NotebookPage = dynamic(() => import("@/features/notebook/pages/NotebookPage").then((module) => module.NotebookPage), { loading: PanelLoading });
const BusinessAnalysisView = dynamic(() => import("@/features/it-projects/pages/BusinessAnalysisView").then((module) => module.BusinessAnalysisView), { loading: PanelLoading });
const SettingsPage = dynamic(() => import("@/features/settings/pages/SettingsPage").then((module) => module.SettingsPage), { loading: PanelLoading });
const ClickUpPendingView = dynamic(() => import("@/features/clickup/pages/ClickUpPendingView").then((module) => module.ClickUpPendingView), { loading: PanelLoading });

const VENUE_OPTIONS = [
  "Office - Meeting Room",
  "Office - Small Meeting Room",
  "Office - Board Room",
  "Office - Co-working Area",
  "Online Meeting",
  "Other / Custom..."
];

type SignedInUser = { id: number | string; username: string; email: string; color?: string; profilePicture?: string | null; initials?: string };
let activeBrowserUser: SignedInUser | null = null;
const localDesktopUser: SignedInUser = {
  id: "mosaic-local",
  username: "Local User",
  email: "",
  initials: "LU",
};

/** Adds names that are not in the list yet (case-insensitive), keeping the existing order. */
function mergeNames(current: string[], extra?: string[]) {
  const next = [...current];
  for (const name of extra || []) {
    const trimmed = name.trim();
    if (trimmed && !next.some((existing) => existing.toLowerCase() === trimmed.toLowerCase())) next.push(trimmed);
  }
  return next;
}

function formatMeetingDate(value?: string) {
  if (!value) return "Automatic";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function formatMeetingTime(value?: string) {
  if (!value) return "On start";
  const [hour, minute] = value.split(":").map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return value;
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export default function AppShell() {
  const { runStructured, processSource } = useEchoAI();
  const pathname = usePathname();
  const router = useRouter();
  const { state: updateState, checkForUpdates, installUpdate } = useDesktopUpdater();
  const [isUpdateDialogOpen, setIsUpdateDialogOpen] = useState(false);
  // Desktop uses a local profile; hosted web keeps ClickUp authentication.
  const [authStatus, setAuthStatus] = useState<"loading" | "authenticated" | "unauthenticated">(desktopMode || activeBrowserUser ? "authenticated" : "loading");
  const [authUser, setAuthUser] = useState<SignedInUser | null>(desktopMode ? localDesktopUser : activeBrowserUser);

  const openUpdateDialog = () => {
    setIsUpdateDialogOpen(true);
    if (["idle", "up-to-date", "error", "unsupported"].includes(updateState.status)) void checkForUpdates();
  };

  const checkAuth = async () => {
    if (desktopMode) {
      setAuthUser(localDesktopUser);
      setAuthStatus("authenticated");
      return;
    }
    try {
      const res = await fetch("/api/auth/me");
      if (res.ok) {
        const data = await res.json();
        if (data.authenticated && data.user) {
          const nextUser = data.user as SignedInUser;
          if (activeBrowserUser && String(activeBrowserUser.id) !== String(nextUser.id)) {
            void clearBrowserPageCache(String(activeBrowserUser.id));
          }
          activeBrowserUser = nextUser;
          setAuthUser(data.user);
          setAuthStatus("authenticated");
          return;
        }
      }
    } catch (err) {
      console.error("[Auth] Check failed:", err);
    }
    if (activeBrowserUser) {
      void clearBrowserPageCache(String(activeBrowserUser.id));
    }
    activeBrowserUser = null;
    setAuthUser(null);
    setAuthStatus("unauthenticated");
  };

  useEffect(() => {
    if (!desktopMode && !activeBrowserUser) void checkAuth();
  }, []);

  useEffect(() => {
    if (authStatus !== "unauthenticated") return;
    const desktop = (window as Window & { mosaicDesktop?: { scheduleReminder: (input: { enabled: boolean; intervalSeconds: number; taskNames: string[] }) => void } }).mosaicDesktop;
    desktop?.scheduleReminder({ enabled: false, intervalSeconds: 1, taskNames: [] });
  }, [authStatus]);

  const studioRecorder = useStudioRecorderContext();

  const handleSignOut = async () => {
    if (studioRecorder.status === "recording" || studioRecorder.status === "paused") {
      studioRecorder.stop();
    }
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (err) {
      console.error("[Auth] Logout failed:", err);
    }
    if (activeBrowserUser) {
      void clearBrowserPageCache(String(activeBrowserUser.id));
    }
    activeBrowserUser = null;
    setAuthUser(null);
    setAuthStatus("unauthenticated");
    window.location.href = "/";
  };

  const [stage, setStage] = useState<Stage>("Input");
  const notetakerRef = useRef<HTMLDivElement>(null);
  const [isNotetakerFullscreen, setIsNotetakerFullscreen] = useState(false);
  const [missedTopics, setMissedTopics] = useState<DiscoveredTopicItem[]>([]);
  const [topicQuery, setTopicQuery] = useState("");
  const [isDiscoveringTopics, setIsDiscoveringTopics] = useState(false);
  const [autoDiscoverEnabled, setAutoDiscoverEnabled] = useState(true);
  const [hasAutoDiscovered, setHasAutoDiscovered] = useState(false);
  const [reviewTab, setReviewTab] = useState<MeetingWorkspaceTab>("summary");
  const meetingAssignees = useMeetingAssignees(reviewTab === "actions");
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [studioMode, setStudioMode] = useState<StudioDisplayMode>("panel");
  const [isLoading, setIsLoading] = useState(false);
  const [loadingText, setLoadingText] = useState("");
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [showFinalizeModal, setShowFinalizeModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [showDiscoverTopicsModal, setShowDiscoverTopicsModal] = useState(false);
  const [finalizeAction, setFinalizeAction] = useState<"export" | "archive" | "all">("export");
  const [archiveSpaceId, setArchiveSpaceId] = useState("");
  const [archiveSpaces, setArchiveSpaces] = useState<Array<{ id: string; name: string; teamName: string }>>([]);
  const [loadingArchiveSpaces, setLoadingArchiveSpaces] = useState(false);
  const [audioTelemetry, setAudioTelemetry] = useState<AudioTelemetry | null>(null);

  const openFinalizeModal = (action: "export" | "archive" | "all" = "export") => {
    setFinalizeAction(action);
    setShowFinalizeModal(true);
    if (!desktopMode && archiveSpaces.length === 0 && !loadingArchiveSpaces) {
      setLoadingArchiveSpaces(true);
      discoverClickUpLists()
        .then((data) => {
          const spaces = data.spaces || [];
          setArchiveSpaces(spaces);
          if (spaces.length > 0 && !archiveSpaceId) {
            setArchiveSpaceId(spaces[0].id);
          }
        })
        .catch(() => setArchiveSpaces([]))
        .finally(() => setLoadingArchiveSpaces(false));
    }
  };

  useEffect(() => {
    if (!isLoading) { setLoadingProgress(0); return; }
    setLoadingProgress(12);
    const timer = window.setInterval(() => setLoadingProgress((value) => Math.min(value + 8, 92)), 700);
    return () => window.clearInterval(timer);
  }, [isLoading]);

  useEffect(() => {
    if (desktopMode || !showArchiveModal) return;
    setLoadingArchiveSpaces(true);
    discoverClickUpLists().then((data) => setArchiveSpaces(data.spaces || [])).catch(() => setArchiveSpaces([])).finally(() => setLoadingArchiveSpaces(false));
  }, [showArchiveModal]);

  // System Key state

  // Unified Meeting Source state
  // Live recording is the primary meeting path. Upload remains available as a secondary path.
  const [sourceTab, setSourceTab] = useState<"source" | "record">("record");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [pastedText, setPastedText] = useState("");
  const [additionalMeetingNotes, setAdditionalMeetingNotes] = useState("");
  const [recordedDurationSeconds, setRecordedDurationSeconds] = useState<number | null>(null);

  // Navigation Shell & View State
  const [currentView, setCurrentView] = useState<NavView>(() => navViewForPath(pathname || "") || "dashboard");

  useEffect(() => {
    const handleFullscreenChange = () => setIsNotetakerFullscreen(document.fullscreenElement === notetakerRef.current);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const toggleNotetakerFullscreen = async () => {
    if (!notetakerRef.current) return;
    if (document.fullscreenElement === notetakerRef.current) await document.exitFullscreen();
    else await notetakerRef.current.requestFullscreen();
  };
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isUniversalEchoOpen, setIsUniversalEchoOpen] = useState(false);
  const [archivedMeetings, setArchivedMeetings] = useState<ArchivedMeeting[]>([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try { setIsSidebarCollapsed(window.localStorage.getItem("mosaic.sidebar.collapsed.v1") === "true"); }
      catch { /* Keep the expanded first-use default when local storage is unavailable. */ }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  // Page Access Governance state
  const [allowedPages, setAllowedPages] = useState<NavView[]>([]);
  const [governanceStatus, setGovernanceStatus] = useState<"loading" | "ready" | "error">("loading");
  const [sidebarOrder, setSidebarOrder] = useState<NavView[]>([
    "dashboard", "business-analysis", "meetings", "notebook",
  ]);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [askEchoEnabled, setAskEchoEnabled] = useState(true);
  const [allowedFeatures, setAllowedFeatures] = useState<string[]>(["ask-echo", "notetaker-record", "notetaker-upload", "meetings-export"]);

  const canReadMeetings = isAdminUser || allowedPages.includes("meetings") || allowedPages.includes("dashboard");
  const meetingsQuery = useBrowserPageQuery<{ meetings: ArchivedMeeting[] }>(
    authUser?.id ? String(authUser.id) : undefined,
    "meetings:all",
    async () => {
      const personalListId = typeof window !== "undefined" ? localStorage.getItem("project_echo_personal_list_id") || undefined : undefined;
      const result = await fetchMeetings(undefined, personalListId);
      return { meetings: Array.isArray(result.meetings) ? result.meetings : [] };
    },
    governanceStatus === "ready" && canReadMeetings && (currentView === "dashboard" || currentView === "meetings" || currentView === "minutes"),
  );

  useEffect(() => {
    const nextMeetings = meetingsQuery.data?.meetings;
    if (!nextMeetings) return;
    setArchivedMeetings(nextMeetings);
    if (nextMeetings.length > 0) setSelectedMeetingId((current) => current || nextMeetings[0].id);
  }, [meetingsQuery.data]);

  useEffect(() => {
    if (!pathname) return;
    if (pathname === "/") {
      const legacyView = new URLSearchParams(window.location.search).get("view");
      const legacyRoute = legacyView && navRouteForView(legacyView as NavView);
      if (legacyRoute) {
        setCurrentView(legacyView as NavView);
        const target = new URL(window.location.href);
        target.pathname = legacyRoute;
        target.searchParams.delete("view");
        router.replace(`${target.pathname}${target.search}${target.hash}`);
      } else {
        setCurrentView("dashboard");
      }
      return;
    }
    const routeView = navViewForPath(pathname);
    if (routeView) setCurrentView(routeView);
  }, [pathname, router]);

  // The standalone desktop app has no account or page-permission service.
  useEffect(() => {
    const pages: NavView[] = ["dashboard", "business-analysis", "meetings", "notebook", "minutes", "clickup", "usage", "settings"];
    setAllowedPages(pages);
    setSidebarOrder(pages);
    setAskEchoEnabled(true);
    setAllowedFeatures(["ask-echo", "notetaker-record", "notetaker-upload", "meetings-export"]);
    setGovernanceStatus("ready");
  }, []);

  const isPageAllowed = (view: NavView) => {
    if (isAdminUser) return true;
    if (view === "notebook") return allowedPages.includes("notebook");
    return allowedPages.includes(view);
  };

  useEffect(() => {
    if (governanceStatus !== "ready" || !pathname) return;
    const routeView = navViewForPath(pathname);
    if (!routeView || isPageAllowed(routeView)) return;
    const fallbackView = allowedPages.find((page) => navRouteForView(page)) || "dashboard";
    router.replace(navRouteForView(fallbackView) || "/dashboard");
  }, [allowedPages, authUser, governanceStatus, isAdminUser, pathname, router]);

  // Clicking a ClickUp desktop notification opens the ClickUp page.
  useEffect(() => {
    const bridge = (window as Window & { mosaicDesktop?: { onClickUpOpen?: (listener: () => void) => () => void } }).mosaicDesktop;
    return bridge?.onClickUpOpen?.(() => {
      setCurrentView("clickup");
      router.push("/clickup");
    });
  }, [router]);

  const handleSelectView = (view: NavView) => {
    if (isPageAllowed(view)) {
      if (authUser) prefetchPageApis(String(authUser.id), view);
      setCurrentView(view);
      const route = navRouteForView(view);
      if (route && route !== pathname) router.push(route);
    }
  };

  // Ensure scroll position resets to top when entering or switching notetaker views
  useEffect(() => {
    if (currentView === "minutes") {
      const mainEl = document.querySelector("main");
      if (mainEl) mainEl.scrollTop = 0;
      window.scrollTo(0, 0);
    }
  }, [currentView, stage, sourceTab]);

  // App Meeting Data
  const [transcript, setTranscript] = useState("");
  const [metadata, setMetadata] = useState<any>({
    date: new Date().toISOString().split("T")[0],
    start_time: new Date().toTimeString().slice(0, 5),
    end_time: "",
    meeting_type: "Internal",
    location: VENUE_OPTIONS[0],
    custom_location: "",
    client_name: "",
    prepared_by: "",
    prep_designation: "Executive Member",
    workspace: "",
    department: "",
    space_id: "",
    confirmed_by: "Client Rep or Lead",
    conf_designation: "Designation / Title"
  });
  const autoMeetingNameRef = useRef<string | null>(null);

  // Team attendees (tag chips)
  const [primeAttendees, setPrimeAttendees] = useState<string[]>([]);
  const [newPrimeAttendee, setNewPrimeAttendee] = useState("");

  // External Attendees (Tag Chips)
  const [externalAttendees, setExternalAttendees] = useState<string[]>([]);
  const [newExternalAttendee, setNewExternalAttendee] = useState("");

  // Review state
  const [momItems, setMomItems] = useState<any[]>([]);
  const [actionItems, setActionItems] = useState<MeetingActionItem[]>([]);
  const [meetingSummary, setMeetingSummary] = useState("");
  const [meetingBottomLine, setMeetingBottomLine] = useState("");
  const [otherDiscussions, setOtherDiscussions] = useState("");
  const [showReviewAssist, setShowReviewAssist] = useState(true);

  // Handle Drag and Drop events
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      setSelectedFile(file);
      handleUnifiedSourceSubmission(file);
    }
  };

  // Team attendees chip handlers
  const addPrimeAttendee = () => {
    if (newPrimeAttendee.trim() && !primeAttendees.includes(newPrimeAttendee.trim())) {
      setPrimeAttendees([...primeAttendees, newPrimeAttendee.trim()]);
      setNewPrimeAttendee("");
    }
  };

  const removePrimeAttendee = (name: string) => {
    setPrimeAttendees(primeAttendees.filter((a) => a !== name));
  };

  // External Attendees chip handlers
  const addExternalAttendee = () => {
    if (newExternalAttendee.trim() && !externalAttendees.includes(newExternalAttendee.trim())) {
      setExternalAttendees([...externalAttendees, newExternalAttendee.trim()]);
      setNewExternalAttendee("");
    }
  };

  const removeExternalAttendee = (name: string) => {
    setExternalAttendees(externalAttendees.filter((a) => a !== name));
  };

  // Compute effective metadata including custom location and attendees lists
  const getEffectiveMetadata = () => {
    const effectiveLocation = metadata.location === "Other / Custom..."
      ? (metadata.custom_location?.trim() || "Custom Venue")
      : metadata.location;

    return {
      ...metadata,
      location: effectiveLocation,
      prime_attendees: primeAttendees.join(", "),
      external_attendees: externalAttendees.join(", ")
    };
  };

  const handleRecordingStart = (startTime: string) => {
    setMetadata((prev: any) => ({ ...prev, start_time: startTime, end_time: "" }));
  };

  const handleRecordingStop = (endTime: string) => {
    setMetadata((prev: any) => ({ ...prev, end_time: endTime }));
  };

  const abortControllerRef = useRef<AbortController | null>(null);

  const handleCancelProcessing = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
  };

  // File Selection (Auto-processed immediately upon selection)
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      handleUnifiedSourceSubmission(file);
    }
  };

  // Unified submission: handles files (audio, pdf, docx, txt) OR direct pasted text
  const handleUnifiedSourceSubmission = async (fileOverride?: File, preparedTranscript?: string, notesOverride?: string) => {
    const fileToUse = fileOverride || selectedFile;
    const hasFile = !!fileToUse;
    const hasText = pastedText.trim().length > 0;
    const notesToUse = notesOverride !== undefined ? notesOverride : additionalMeetingNotes;

    if (!hasFile && !hasText) {
      alert("Please upload a file (audio, document, PDF, text) or paste meeting text.");
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    setIsStudioOpen(false);
    setIsLoading(true);
    setLoadingText("Analyzing source content...");

    try {
      const res = await processSource(
        preparedTranscript
          ? { text: preparedTranscript }
          : { file: fileToUse, text: !fileToUse && hasText ? pastedText : undefined },
        (status) => setLoadingText(status),
        abortController.signal
      );

      const rawTranscript = preparedTranscript || res.transcript || "";
      const fullTranscript = notesToUse && notesToUse.trim()
        ? `=== MEETING NOTES ===\n${notesToUse.trim()}\n\n=== TRANSCRIPT ===\n${rawTranscript}`
        : rawTranscript;

      setTranscript(fullTranscript);
      if (res.telemetry) {
        setAudioTelemetry(res.telemetry);
        if (res.telemetry.originalDurationSec > 0) {
          setRecordedDurationSeconds(Math.round(res.telemetry.originalDurationSec));
        }
      }
      if (rawTranscript.trim()) {
        try {
          const suggestion = await runStructured<{ meeting_title: string; meeting_type: string; location: string; attendees: string[] }>(
            'Extract meeting details from the transcript. Create a concise, specific title in 3 to 8 words; use a company or client only if named and avoid generic titles. Set meeting_type to Internal, External, or Team only when supported, otherwise an empty string. Set location only if a venue is explicitly mentioned, otherwise an empty string. Return strict JSON with meeting_title, meeting_type, location, and attendees (names explicitly mentioned). Do not infer details.',
            rawTranscript,
            { model: "haiku", feature: "Meeting details" },
          );
          const suggestedTitle = String(suggestion.meeting_title || "").trim();
          const suggestedType = ["Internal", "External", "Team"].find((value) => value === suggestion.meeting_type);
          const suggestedLocation = VENUE_OPTIONS.find((value) => value === suggestion.location);
          setMetadata((current: any) => {
            const currentTitle = String(current.client_name || "").trim();
            const canApplyTitle = Boolean(suggestedTitle && (!currentTitle || currentTitle === autoMeetingNameRef.current));
            if (canApplyTitle) autoMeetingNameRef.current = suggestedTitle;
            return {
              ...current,
              client_name: canApplyTitle ? suggestedTitle : current.client_name,
              meeting_type: suggestedType || current.meeting_type,
              location: suggestedLocation || current.location,
            };
          });
          // Attendees remain manual, even if names appear in the transcript.
        } catch {
          // Keep processing if Claude metadata extraction is unavailable.
        }
      }

      // Automatically synthesize minutes draft
      setLoadingText("Synthesizing structured Minutes of the Meeting...");
      const topics = "Meeting discussions and decisions";
      const momRes = await runStructured<any>(
        `Create factual meeting minutes in JSON. Return fields: summary, bottom_line, matched_items (array of objects with topic_title, category, importance, why_it_matters, discussion_point, evidence_quote, action_plan, indicative_delivery_date, person_in_charge, confidence), recommended_missed_points (same item shape), and other_discussions. Use only supported facts. Distinguish decisions from proposals and open questions. Only create action plans for explicit commitments. Use direct transcript evidence and timestamps; meeting notes are context and never evidence quotes. Summary should be one concise paragraph; bottom_line should separately state the outcome or unresolved status. Omit routine chatter. For each discussion point, write one introductory paragraph followed by optional hyphen bullets. Use empty arrays or strings where appropriate.`,
        `<topics_of_interest>\n${topics}\n</topics_of_interest>\n\n<meeting_notes>\n${notesToUse || "No meeting notes provided."}\n</meeting_notes>\n\n<transcript>\n${rawTranscript || pastedText}\n</transcript>`,
        { model: "sonnet", feature: "Meeting minutes" },
      );

      if (!metadata.end_time) setMetadata((current: any) => ({ ...current, end_time: new Date().toTimeString().slice(0, 5) }));

      setMomItems(
        (momRes.matched_items || []).map((item: any, idx: number) => ({
          id: item.id || `dp_${Date.now()}_${idx}`,
          topic_title: item.topic_title || item.topic || `Discussion ${idx + 1}`,
          category: item.category || "",
          importance: item.importance || "",
          why_it_matters: item.why_it_matters || "",
          discussion_point: item.discussion_point || "",
          evidence_quote: item.evidence_quote || item.evidence || "",
          action_suggestion: {
            action_plan: item.action_plan === "None" ? "" : item.action_plan || "",
            target_date: item.target_date === "TBD" ? "" : item.target_date || "",
            person_in_charge: item.person_in_charge === "Unassigned" ? "" : item.person_in_charge || "",
          },
        }))
      );
      setMeetingSummary(String(momRes.summary || "").trim());
      setMeetingBottomLine(String(momRes.bottom_line || "").trim());
      setActionItems([]);
      setMissedTopics(
        Array.isArray(momRes.recommended_missed_points)
          ? momRes.recommended_missed_points.map((item: any) => ({
              topic_title: String(item.topic_title || item.topic || "Untitled Topic").trim(),
              discussion_point: String(item.discussion_point || "Review and refine discussion details from meeting transcript.").trim(),
              evidence_quote: String(item.evidence_quote || item.quote || "").trim(),
              action_plan: String(item.action_plan || "None").trim(),
              indicative_delivery_date: String(item.indicative_delivery_date || item.target_date || "TBD").trim(),
              person_in_charge: String(item.person_in_charge || item.pic || "Unassigned").trim(),
              confidence: item.confidence || "High",
            }))
          : []
      );
      setHasAutoDiscovered(false);
      setOtherDiscussions(momRes.other_discussions || "");
      setStage("Review");
    } catch (err: any) {
      if (err?.name === "AbortError" || abortController.signal.aborted) {
        console.log("Audio processing aborted by user");
        return;
      }
      alert(`Source processing notice:\n\n${err.message}`);
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  const handleSendToNotetaker = (file: File, notes: StudioNote[], preparedTranscript?: string) => {
    setSelectedFile(file);
    if (studioRecorder.elapsedSeconds > 0) {
      setRecordedDurationSeconds(studioRecorder.elapsedSeconds);
    }
    const currentSessionId = studioRecorder.sessionId;
    if (currentSessionId) {
      clearSession(currentSessionId).catch(() => {});
    }
    const notesText = notes && notes.length > 0
      ? notes.map((n) => `${n.timestamp} ${n.text}`).join("\n")
      : "";
    if (notesText) {
      setAdditionalMeetingNotes(notesText);
    }
    setCurrentView("minutes");
    setStage("Input");
    setIsStudioOpen(false);
    setStudioMode("panel");
    handleUnifiedSourceSubmission(file, preparedTranscript, notesText);
  };

  const handleGenerateMinutes = async () => {
    const content = transcript || pastedText;
    if (!content) {
      alert("Please provide meeting audio, a document, or text first.");
      return;
    }
    setIsLoading(true);
    setLoadingText("Synthesizing structured minutes...");
    try {
      const topics = "Meeting discussions and decisions";
      const res = await runStructured<any>(
        `Create factual meeting minutes in JSON. Return fields: summary, bottom_line, matched_items (array of objects with topic_title, category, importance, why_it_matters, discussion_point, evidence_quote, action_plan, indicative_delivery_date, person_in_charge, confidence), recommended_missed_points (same item shape), and other_discussions. Use only supported facts. Distinguish decisions from proposals and open questions. Only create action plans for explicit commitments. Use direct transcript evidence and timestamps; meeting notes are context and never evidence quotes. Summary should be one concise paragraph; bottom_line should separately state the outcome or unresolved status. Omit routine chatter. For each discussion point, write one introductory paragraph followed by optional hyphen bullets. Use empty arrays or strings where appropriate.`,
        `<topics_of_interest>\n${topics}\n</topics_of_interest>\n\n<meeting_notes>\n${additionalMeetingNotes || "No meeting notes provided."}\n</meeting_notes>\n\n<transcript>\n${content}\n</transcript>`,
        { model: "sonnet", feature: "Meeting minutes" },
      );
      if (!metadata.end_time) setMetadata((current: any) => ({ ...current, end_time: new Date().toTimeString().slice(0, 5) }));
      setMomItems(
        (res.matched_items || []).map((item: any, idx: number) => ({
          id: item.id || `dp_${Date.now()}_${idx}`,
          topic_title: item.topic_title || item.topic || `Discussion ${idx + 1}`,
          category: item.category || "",
          importance: item.importance || "",
          why_it_matters: item.why_it_matters || "",
          discussion_point: item.discussion_point || "",
          evidence_quote: item.evidence_quote || item.evidence || "",
          action_suggestion: {
            action_plan: item.action_plan === "None" ? "" : item.action_plan || "",
            target_date: item.indicative_delivery_date === "TBD" ? "" : item.indicative_delivery_date || "",
            person_in_charge: item.person_in_charge === "Unassigned" ? "" : item.person_in_charge || "",
          },
        }))
      );
      setMeetingSummary(String(res.summary || "").trim());
      setMeetingBottomLine(String(res.bottom_line || "").trim());
      setActionItems([]);
      setOtherDiscussions(res.other_discussions || "");
      setStage("Review");
    } catch (err: any) {
      alert(`Synthesis notice:\n\n${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  // Review table operations
  const addRow = () => {
    setMomItems([
      ...momItems,
      {
        id: `dp_${Date.now()}_${momItems.length}`,
        topic_title: "",
        discussion_point: "",
        evidence_quote: "",
      }
    ]);
  };

  const addActionItem = (discussion: any) => {
    setActionItems((current) => [...current, createActionFromDiscussion(discussion, `action-${Date.now()}-${current.length}`)]);
    setReviewTab("actions");
  };

  const removeRow = (index: number) => {
    setMomItems(momItems.filter((_, i) => i !== index));
  };

  const moveRow = (index: number, dir: number) => {
    if (index + dir < 0 || index + dir >= momItems.length) return;
    const newItems = [...momItems];
    const temp = newItems[index];
    newItems[index] = newItems[index + dir];
    newItems[index + dir] = temp;
    setMomItems(newItems);
  };

  const addMissedTopic = (index: number = 0) => {
    const suggestion = missedTopics[index];
    if (!suggestion) return;
    setMomItems([
      ...momItems,
      {
        id: `dp_${Date.now()}_${momItems.length}`,
        topic_title: suggestion.topic_title,
        discussion_point: suggestion.discussion_point || "Review and complete the discussion details.",
        evidence_quote: suggestion.evidence_quote || "",
        action_suggestion: {
          action_plan: suggestion.action_plan === "None" ? "" : suggestion.action_plan || "",
          target_date: suggestion.indicative_delivery_date === "TBD" ? "" : suggestion.indicative_delivery_date || "",
          person_in_charge: suggestion.person_in_charge === "Unassigned" ? "" : suggestion.person_in_charge || "",
        },
      }
    ]);
    setMissedTopics((topics) => topics.filter((_, i) => i !== index));
  };

  const addAllMissedTopics = () => {
    if (!missedTopics.length) return;
    const newItems = missedTopics.map((suggestion, idx) => ({
      id: `dp_${Date.now()}_${momItems.length + idx}`,
      topic_title: suggestion.topic_title,
      discussion_point: suggestion.discussion_point || "Review and complete the discussion details.",
      evidence_quote: suggestion.evidence_quote || "",
      action_suggestion: {
        action_plan: suggestion.action_plan === "None" ? "" : suggestion.action_plan || "",
        target_date: suggestion.indicative_delivery_date === "TBD" ? "" : suggestion.indicative_delivery_date || "",
        person_in_charge: suggestion.person_in_charge === "Unassigned" ? "" : suggestion.person_in_charge || "",
      },
    }));
    setMomItems([...momItems, ...newItems]);
    setMissedTopics([]);
  };

  const addMissedAction = (index: number) => {
    const suggestion = missedTopics[index];
    if (!suggestion?.action_plan || suggestion.action_plan === "None") return;
    const existingDiscussion = momItems.find((item) =>
      String(item.topic_title || item.topic || "").trim().toLowerCase() === suggestion.topic_title.trim().toLowerCase()
    );
    const discussionId = existingDiscussion?.id || `dp_${Date.now()}_${momItems.length}`;
    if (!existingDiscussion) {
      setMomItems((items) => [...items, {
        id: discussionId,
        topic_title: suggestion.topic_title,
        discussion_point: suggestion.discussion_point || "",
        evidence_quote: suggestion.evidence_quote || "",
      }]);
    }
    setActionItems((items) => [...items, {
      id: `action-${Date.now()}-${items.length}`,
      discussion_point_id: discussionId,
      action_plan: suggestion.action_plan,
      target_date: suggestion.indicative_delivery_date === "TBD" ? "" : suggestion.indicative_delivery_date || "",
      person_in_charge: suggestion.person_in_charge === "Unassigned" ? "" : suggestion.person_in_charge || "",
      assignee_ids: [],
    }]);
    setMissedTopics((topics) => topics.filter((_, currentIndex) => currentIndex !== index));
  };

  const addAllMissedActions = () => {
    const candidates = missedTopics.filter((topic) => topic.action_plan && topic.action_plan !== "None");
    if (!candidates.length) return;
    const now = Date.now();
    const newDiscussions: any[] = [];
    const newActions: MeetingActionItem[] = [];
    candidates.forEach((suggestion, index) => {
      const existing = momItems.find((item) => String(item.topic_title || item.topic || "").trim().toLowerCase() === suggestion.topic_title.trim().toLowerCase())
        || newDiscussions.find((item) => String(item.topic_title).trim().toLowerCase() === suggestion.topic_title.trim().toLowerCase());
      const discussionId = existing?.id || `dp_${now}_${index}`;
      if (!existing) newDiscussions.push({ id: discussionId, topic_title: suggestion.topic_title, discussion_point: suggestion.discussion_point || "", evidence_quote: suggestion.evidence_quote || "" });
      newActions.push({
        id: `action-${now}-${index}`,
        discussion_point_id: discussionId,
        action_plan: suggestion.action_plan,
        target_date: suggestion.indicative_delivery_date === "TBD" ? "" : suggestion.indicative_delivery_date || "",
        person_in_charge: suggestion.person_in_charge === "Unassigned" ? "" : suggestion.person_in_charge || "",
        assignee_ids: [],
      });
    });
    setMomItems((items) => [...items, ...newDiscussions]);
    setActionItems((items) => [...items, ...newActions]);
    const candidateTitles = new Set(candidates.map((topic) => topic.topic_title));
    setMissedTopics((topics) => topics.filter((topic) => !candidateTitles.has(topic.topic_title)));
  };

  const dismissMissedTopic = (index: number) => {
    setMissedTopics((topics) => topics.filter((_, i) => i !== index));
  };

  const discoverTopics = async (queryOverride?: string) => {
    if (!transcript || isDiscoveringTopics) return;
    setIsDiscoveringTopics(true);
    const activeQuery = queryOverride !== undefined ? queryOverride : topicQuery;
    try {
      const data = await runStructured<{ topics: DiscoveredTopicItem[] }>(
        `Find material discussion points missing from the current minutes. ${activeQuery?.trim() ? `Focus the review on: ${activeQuery.trim()}.` : "Review the whole transcript."} Exclude topics already covered. Return JSON {"topics":[...]}; each item must have topic_title, discussion_point, evidence_quote, action_plan, indicative_delivery_date, person_in_charge, confidence (High, Medium, or Low). Only include source-supported decisions, actions, risks, open questions, or important context. Existing topics: ${momItems.map((item) => item.topic_title).join("; ") || "none"}.`,
        `<meeting_notes>\n${additionalMeetingNotes}\n</meeting_notes>\n\n<transcript>\n${transcript}\n</transcript>`,
        { model: "haiku", feature: "Discover topics" },
      );
      const incomingList: DiscoveredTopicItem[] = data.topics || [];
      if (activeQuery?.trim() && missedTopics.length > 0) {
        const existingSet = new Set(missedTopics.map((t) => t.topic_title.toLowerCase().trim()));
        const uniqueIncoming = incomingList.filter((t) => !existingSet.has(t.topic_title.toLowerCase().trim()));
        setMissedTopics([...uniqueIncoming, ...missedTopics]);
      } else {
        setMissedTopics(incomingList);
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : "Unable to discover topics.");
    } finally {
      setIsDiscoveringTopics(false);
    }
  };

  // Auto-discover uncaptured topics upon entering Review stage if enabled
  useEffect(() => {
    if (stage === "Review" && autoDiscoverEnabled && !hasAutoDiscovered && transcript?.trim() && !isDiscoveringTopics) {
      if (missedTopics.length === 0) {
        setHasAutoDiscovered(true);
        discoverTopics("");
      }
    }
  }, [stage, autoDiscoverEnabled, hasAutoDiscovered, transcript, missedTopics.length, isDiscoveringTopics]);

  // Export handlers with effective metadata
  const combinedMeetingSummary = [meetingSummary.trim(), meetingBottomLine.trim()]
    .filter(Boolean)
    .join("\n\n");

  const handleExportWord = async () => {
    const effectiveMeta = getEffectiveMetadata();
    if (!effectiveMeta.client_name?.trim()) {
      openFinalizeModal("export");
      return;
    }
    setIsLoading(true);
    setLoadingText("Generating Word Document (.docx)...");
    try {
      await exportWord(effectiveMeta, momItems, actionItems.map((action) => {
        const source = momItems.find((item) => String(item.id) === String(action.discussion_point_id));
        return { ...action, discussion_point_title: source?.topic_title || source?.topic || "", discussion_point: source?.discussion_point || "" };
      }), combinedMeetingSummary, otherDiscussions);
      setShowFinalizeModal(false);
      setShowExportModal(false);
    } catch (err: any) {
      alert("Failed to export Word document.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportPdf = async () => {
    const effectiveMeta = getEffectiveMetadata();
    if (!effectiveMeta.client_name?.trim()) {
      openFinalizeModal("export");
      return;
    }
    setIsLoading(true);
    setLoadingText("Generating PDF (.pdf)...");
    try {
      await exportPdf(effectiveMeta, momItems, actionItems.map((action) => {
        const source = momItems.find((item) => String(item.id) === String(action.discussion_point_id));
        return { ...action, discussion_point_title: source?.topic_title || source?.topic || "", discussion_point: source?.discussion_point || "" };
      }), combinedMeetingSummary, otherDiscussions);
      setShowFinalizeModal(false);
      setShowExportModal(false);
    } catch (err: any) {
      alert("Failed to export PDF.");
    } finally {
      setIsLoading(false);
    }
  };

  const activeMediaFile = selectedFile || studioRecorder.recordedFile;

  const handleExportRecording = () => {
    if (!activeMediaFile) return;
    const url = URL.createObjectURL(activeMediaFile);
    const link = document.createElement("a");
    link.href = url;
    link.download = activeMediaFile.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSaveToDb = async (overrideSpaceId?: string, options?: { listId?: string; isConfidential?: boolean; idempotencyKey?: string }) => {
    const effectiveMeta = getEffectiveMetadata();
    if (!effectiveMeta.client_name?.trim()) {
      openFinalizeModal("archive");
      return;
    }
    const isConfidential = Boolean(options?.isConfidential);
    const targetListId = options?.listId;
    const spaceToUse = overrideSpaceId || metadata.space_id || archiveSpaceId;
    if (!desktopMode && !isConfidential && !spaceToUse) { 
      openFinalizeModal("archive"); 
      return; 
    }
    setIsLoading(true);
    setLoadingText(desktopMode ? "Saving meeting locally..." : isConfidential ? "Saving meeting to Private list in ClickUp..." : "Saving meeting to ClickUp...");
    try {
      const effectiveMeta = getEffectiveMetadata();
      const calcDurationSeconds = recordedDurationSeconds || (audioTelemetry?.originalDurationSec ? Math.round(audioTelemetry.originalDurationSec) : undefined);
      let fallbackMinutes: number | undefined;
      if (effectiveMeta.start_time && effectiveMeta.end_time) {
        const [sh, sm] = effectiveMeta.start_time.split(":").map(Number);
        const [eh, em] = effectiveMeta.end_time.split(":").map(Number);
        if (!isNaN(sh) && !isNaN(sm) && !isNaN(eh) && !isNaN(em)) {
          const diff = (eh * 60 + em) - (sh * 60 + sm);
          if (diff > 0) fallbackMinutes = diff;
        }
      }
      const finalDurationMinutes = calcDurationSeconds ? Math.max(1, Math.round(calcDurationSeconds / 60)) : fallbackMinutes;
      const finalDurationSeconds = calcDurationSeconds || (finalDurationMinutes ? finalDurationMinutes * 60 : undefined);

      const recType = (selectedFile?.type.startsWith("video/") || studioRecorder.mediaType === "video") ? "video" : "audio";
      const recFormat = selectedFile ? selectedFile.name.split(".").pop() : (studioRecorder.mediaType === "video" ? "webm" : "mp3");

      const payloadMeta = {
        ...effectiveMeta,
        recording_type: recType,
        recording_format: recFormat,
        ...(finalDurationMinutes ? { duration_minutes: finalDurationMinutes } : {}),
        ...(finalDurationSeconds ? { duration_seconds: finalDurationSeconds } : {}),
        ...(spaceToUse ? { space_id: spaceToUse } : {}),
        ...(targetListId ? { list_id: targetListId } : {}),
        ...(options?.idempotencyKey ? { idempotency_key: options.idempotencyKey } : {}),
        is_confidential: isConfidential,
        status: "archived",
      };
      const res = await saveMeeting(payloadMeta, momItems, actionItems, combinedMeetingSummary, otherDiscussions, transcript, additionalMeetingNotes);
      const newMeetingId = res.meeting_id || `MOM-${Date.now()}`;
      const newRecord: ArchivedMeeting = {
        id: newMeetingId,
        meeting_id: newMeetingId,
        title: effectiveMeta.client_name || "Executive Meeting",
        date: effectiveMeta.date || new Date().toISOString().split("T")[0],
        recording_type: recType,
        recording_format: recFormat,
        meeting_type: (effectiveMeta.meeting_type as any) || "Internal",
        duration_minutes: finalDurationMinutes,
        duration_seconds: finalDurationSeconds,
        location: effectiveMeta.location || "",
        attendees_prime: primeAttendees,
        attendees_external: externalAttendees,
        summary: combinedMeetingSummary,
        meeting_notes: additionalMeetingNotes,
        items: momItems.map((item, idx) => ({
          id: item.id || `item-${idx}`,
          topic: item.topic_title || `Topic ${idx + 1}`,
          evidence: item.evidence_quote || "",
          discussion_point: item.discussion_point || "",
        })),
        action_items: actionItems,
        transcript: transcript,
        created_at: new Date().toISOString(),
        clickup_space_id: res.clickup?.spaceId,
        clickup_space_name: res.clickup?.spaceName,
        clickup_list_id: res.clickup?.listId,
        clickup_list_name: res.clickup?.listName,
        clickup_task_url: res.clickup?.taskUrl || (res.clickup?.taskId ? `https://app.clickup.com/t/${res.clickup.taskId}` : undefined),
        archive_status: res.clickup?.archiveStatus,
        is_confidential: isConfidential,
      };
      setArchivedMeetings((prev) => [newRecord, ...prev.filter((m) => m.id !== newMeetingId)]);
      setMetadata((current: Record<string, unknown>) => ({ ...current, meeting_id: undefined }));
      setSelectedMeetingId(newMeetingId);
      const personalListId = typeof window !== "undefined" ? localStorage.getItem("project_echo_personal_list_id") || undefined : undefined;
      fetchMeetings(undefined, personalListId).then((data) => {
        if (data.meetings && Array.isArray(data.meetings)) {
          setArchivedMeetings(data.meetings);
        }
      }).catch(() => {});
      const target = res.clickup ? `\nWorkspace: ${res.clickup.workspace}\nDepartment: ${res.clickup.department}\nList: ${res.clickup.listName}\nTask: ${res.clickup.taskUrl || res.clickup.taskId}` : "";
      if (!options) {
        setShowFinalizeModal(false);
        setShowArchiveModal(false); 
        alert((res.message || "Successfully saved meeting to ClickUp!") + target);
      }
      return res;
    } catch (err: any) {
      alert(err?.message || "Unable to save meeting to ClickUp.");
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  // Stage accessibility conditions
  const isReviewAllowed = !!transcript || pastedText.trim().length > 0 || momItems.length > 0;
  // Counts for the Review summary statistics
  const actionItemsCount = actionItems.length;
  const assignedCount = actionItems.filter((item) => item.person_in_charge.trim()).length;

  // ClickUp Session Loading Gate
  if (authStatus === "loading") {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#FAF9F7]">
        <div className="flex flex-col items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="font-serif italic text-3xl font-semibold tracking-wide text-[#1b1d1e]">
              Mosaic
            </span>
            <span className="w-2 h-2 bg-[#C9AB4C]"></span>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#003366]">
            <Loader2 className="w-4 h-4 animate-spin text-[#C9AB4C]" />
            <span>Verifying ClickUp Session...</span>
          </div>
        </div>
      </div>
    );
  }

  const loadingSteps = ["Getting your recording ready", "Transcribing the audio", "Finding the key details", "Preparing your meeting notes"];
  const loadingStepIndex = loadingText.toLowerCase().includes("synth") || loadingText.toLowerCase().includes("minutes") ? 3 : loadingText.toLowerCase().includes("metadata") || loadingText.toLowerCase().includes("details") ? 2 : loadingText.toLowerCase().includes("transcrib") ? 1 : 0;
  const isMeetingWorkspace = currentView === "minutes" && stage === "Input" && sourceTab === "record";

  return (
    <div className={`vscode-workbench flex h-screen w-screen flex-col overflow-hidden bg-bg-primary font-sans text-[#cccccc] ${isUniversalEchoOpen ? "echo-chat-docked" : ""}`}>
      {/* Loading Overlay */}
      {isLoading && (
        <div className="fixed inset-0 bg-[#FFFCFB]/85 z-50 flex flex-col items-center justify-center backdrop-blur-xs">
          <div className="w-full max-w-sm px-6 py-7 bg-[#FFFCFB] border border-[#C9A84C]/50 shadow-lg">
            <div className="flex items-center gap-3 mb-6"><div className="w-9 h-9 rounded-full border-2 border-[#003366] border-t-transparent animate-spin" /><div><p className="text-base font-semibold text-[#003366]">Working on your meeting</p><p className="text-xs text-gray-500 mt-0.5">{loadingSteps[loadingStepIndex]}</p></div></div>
            <div className="space-y-3">{loadingSteps.map((step, index) => <div key={step} className="flex items-center gap-3 text-sm"><span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${index < loadingStepIndex ? "bg-green-600 text-white" : index === loadingStepIndex ? "bg-[#003366] text-white" : "border border-gray-300 text-gray-400"}`}>{index < loadingStepIndex ? "✓" : index + 1}</span><span className={index <= loadingStepIndex ? "text-[#003366]" : "text-gray-400"}>{step}</span></div>)}</div>
          </div>
          <button
            type="button"
            onClick={handleCancelProcessing}
            className="px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 transition-all rounded-none cursor-pointer"
          >
            Cancel Processing
          </button>
        </div>
      )}

      {/* Unified Finalize & Export Modal */}
      <FinalizeMeetingModal
        isOpen={showFinalizeModal}
        onClose={() => setShowFinalizeModal(false)}
        metadata={metadata}
        onUpdateMetadata={setMetadata}
        primeAttendees={primeAttendees}
        onUpdatePrimeAttendees={setPrimeAttendees}
        externalAttendees={externalAttendees}
        onUpdateExternalAttendees={setExternalAttendees}
        onExportWord={handleExportWord}
        onExportPdf={handleExportPdf}
        onEmailPdf={() => setShowEmailModal(true)}
        onExportRecording={activeMediaFile ? handleExportRecording : undefined}
        recordingName={activeMediaFile ? activeMediaFile.name : null}
        onArchiveClickUp={(spaceId, options) => handleSaveToDb(spaceId, options)}
        archiveSpaces={archiveSpaces}
        loadingArchiveSpaces={loadingArchiveSpaces}
        selectedSpaceId={archiveSpaceId}
        onSelectSpaceId={setArchiveSpaceId}
        isProcessing={isLoading}
        processingText={loadingText}
        initialAction={finalizeAction}
        canExport={allowedFeatures.includes("meetings-export")}
      />

      <EmailMeetingModal
        isOpen={showEmailModal}
        onClose={() => setShowEmailModal(false)}
        fromEmail={authUser?.email}
        meeting={{
          title: getEffectiveMetadata().client_name,
          date: getEffectiveMetadata().date,
          metadata: getEffectiveMetadata(),
          items: momItems,
          action_items: actionItems,
          summary: combinedMeetingSummary,
        }}
      />



      <div className="relative flex min-h-0 flex-1 overflow-hidden">
      {/* One persistent Explorer sidebar replaces the icon rail plus flyout panel. */}
      <Sidebar
          currentView={currentView}
          onSelectView={(view) => handleSelectView(view)}
          onPreloadView={(view) => { if (authUser && isPageAllowed(view)) prefetchPageApis(String(authUser.id), view); }}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((collapsed) => {
            const next = !collapsed;
            try { window.localStorage.setItem("mosaic.sidebar.collapsed.v1", String(next)); } catch { /* Session state still works. */ }
            return next;
          })}
          user={authUser}
          onSignOut={desktopMode ? undefined : handleSignOut}
          allowedPages={allowedPages}
          sidebarOrder={sidebarOrder}
        />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden">
        {/* Persistent Slim Topbar */}
        <Topbar
          meetings={archivedMeetings}
          onOpenUpdates={openUpdateDialog}
          onOpenUniversalEcho={() => setIsUniversalEchoOpen(true)}
          onSelectMeeting={(meetingId) => {
            if (isPageAllowed("meetings")) {
              setSelectedMeetingId(meetingId);
              setCurrentView("meetings");
            }
          }}
          onOpenStudio={() => {
            if (isPageAllowed("minutes")) {
              setIsStudioOpen(true);
              setStudioMode("panel");
              setIsUniversalEchoOpen(false);
            }
          }}
          onGoToNotetaker={() => {
            if (isPageAllowed("minutes")) {
              setCurrentView("minutes");
              setStage("Input");
            }
          }}
          showNewMeeting={currentView === "meetings"}
          onNavigateToPage={(page) => handleSelectView(page as NavView)}
          allowedPages={allowedPages as any}
          isAdmin={isAdminUser}
          askEchoEnabled={askEchoEnabled}
          allowedFeatures={allowedFeatures}
          studioRecording={{
            active: studioRecorder.status === "recording" || studioRecorder.status === "paused",
            isMinimized: isStudioOpen && studioMode === "minimized" && (studioRecorder.status === "recording" || studioRecorder.status === "paused"),
            elapsedSeconds: studioRecorder.elapsedSeconds,
            isPaused: studioRecorder.status === "paused",
            onRestore: () => {
              setCurrentView("minutes");
              setStage("Input");
              setSourceTab("record");
              setIsStudioOpen(true);
              setStudioMode("fullscreen");
            },
          }}
        />

        {/* Studio Recovery Banner for crash resilience */}
        <StudioRecoveryBanner
          activeSessionId={studioRecorder.sessionId}
          isRecording={studioRecorder.status === "recording" || studioRecorder.status === "paused"}
          onProcessSession={(file) => {
            setSelectedFile(file);
            setCurrentView("minutes");
            setStage("Input");
            handleUnifiedSourceSubmission(file);
          }}
        />

        {/* Scrollable View Content (Maximized full width without big margin borders) */}
        <main className={`flex-1 min-h-0 ${isMeetingWorkspace ? "h-full overflow-hidden flex flex-col p-0" : currentView === "minutes" ? "overflow-y-auto p-0" : "overflow-y-auto px-4 py-5 md:px-8"}`}>
          {governanceStatus === "loading" ? (
            <div role="status" className="flex min-h-[400px] items-center justify-center p-8 text-sm text-slate-600">
              <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin text-[#C9AB4C]" />
              Checking page access…
            </div>
          ) : governanceStatus === "error" ? (
            <div className="flex min-h-[400px] items-center justify-center p-8">
              <div className="max-w-md border border-slate-200 bg-[#FFFCFB] p-8 text-center shadow-sm">
                <h2 className="text-lg font-semibold text-slate-800">Page access is unavailable</h2>
                <p className="mt-2 text-xs text-slate-600">We couldn’t confirm your access. Try loading the page access settings again.</p>
                <button type="button" onClick={() => window.dispatchEvent(new Event("echo-config-updated"))} className="mt-5 border border-[#003366] bg-[#003366] px-4 py-2 text-xs font-semibold text-white hover:bg-[#002244] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9AB4C]">
                  Try again
                </button>
              </div>
            </div>
          ) : !isPageAllowed(currentView) ? (
            <div className="flex-1 flex items-center justify-center p-8 min-h-[400px]">
              <div className="max-w-md w-full bg-[#FFFCFB] border border-slate-200 p-8 text-center shadow-sm">
                <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto mb-4 text-amber-600">
                  <Lock className="w-6 h-6" />
                </div>
                <h2 className="text-xl font-bold text-slate-800">Access Restricted</h2>
                <p className="text-xs text-slate-600 mt-2">
                  Your account ({authUser?.email || "current user"}) does not have permission to access the <strong>{currentView.toUpperCase()}</strong> page.
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Please contact your administrator to request access.
                </p>
                {allowedPages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleSelectView(allowedPages[0])}
                    className="mt-6 px-4 py-2 bg-[#003366] text-white text-xs font-bold hover:bg-[#002244] transition-colors cursor-pointer"
                  >
                    Go to {allowedPages[0].toUpperCase()}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
          <div className={isMeetingWorkspace ? "h-full w-full flex flex-col min-h-0 overflow-hidden" : currentView === "minutes" ? "min-h-full w-full flex flex-col" : "w-full pb-12"}>
            
            {/* VIEW 1: DASHBOARD */}
            {currentView === "dashboard" && (
              <DashboardView
                meetings={archivedMeetings}
                onOpenClickUp={() => handleSelectView("clickup")}
                onOpenMeeting={(meetingId) => {
                  setSelectedMeetingId(meetingId);
                  setCurrentView("meetings");
                }}
                onNewMinutes={() => {
                  setCurrentView("minutes");
                  setStage("Input");
                }}
              />
            )}

            {currentView === "settings" && <SettingsPage />}

            {currentView === "usage" && <UsageView meetings={archivedMeetings} />}

            {currentView === "clickup" && <ClickUpPendingView onOpenSettings={() => handleSelectView("settings")} />}

            {currentView === "notebook" && <NotebookPage />}

            {currentView === "business-analysis" && <BusinessAnalysisView userId={authUser?.id ? String(authUser.id) : undefined} meetings={archivedMeetings} onLoadMeetings={async () => {
              const personalListId = typeof window !== "undefined" ? localStorage.getItem("project_echo_personal_list_id") || undefined : undefined;
              const result = await fetchMeetings(undefined, personalListId);
              return Array.isArray(result.meetings) ? result.meetings : [];
            }} />}

            {/* VIEW 2: MEETINGS ARCHIVES */}
            {currentView === "meetings" && (
              <MeetingsView
                meetings={archivedMeetings}
                userEmail={authUser?.email}
                onMeetingsChanged={async () => {
                  try {
                    const personalListId = typeof window !== "undefined" ? localStorage.getItem("project_echo_personal_list_id") || undefined : undefined;
                    const data = await fetchMeetings(undefined, personalListId);
                    setArchivedMeetings(Array.isArray(data.meetings) ? data.meetings : []);
                  } catch { /* keep the current list */ }
                }}
                selectedMeetingId={selectedMeetingId}
                onSelectMeeting={(meetingId) => setSelectedMeetingId(meetingId)}
                onSelectMeetingSpace={async (spaceId) => {
                  try {
                    const personalListId = typeof window !== "undefined" ? localStorage.getItem("project_echo_personal_list_id") || undefined : undefined;
                    const data = await fetchMeetings(spaceId, personalListId);
                    const meetingsList = data.meetings || [];
                    setArchivedMeetings(meetingsList);
                    if (meetingsList.length > 0) {
                      setSelectedMeetingId(meetingsList[0].id);
                    } else {
                      setSelectedMeetingId(null);
                    }
                  } catch (error: any) {
                    console.warn("Unable to load meeting space:", error);
                    alert(error.message || "Unable to load meetings for the selected space.");
                  }
                }}
                canExport={allowedFeatures.includes("meetings-export")}
                onUpdateMeeting={async (updated, previousMeeting) => {
                  const response = await fetch("/api/meetings", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ meeting: updated, previousMeeting }),
                  });
                  if (!response.ok) {
                    const data = await response.json().catch(() => ({}));
                    throw new Error(data.error || "Unable to save changes to ClickUp.");
                  }
                  setArchivedMeetings((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
                }}
                onMoveMeeting={async (updated) => {
                  setArchivedMeetings((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
                  const personalListId = typeof window !== "undefined" ? localStorage.getItem("project_echo_personal_list_id") || undefined : undefined;
                  fetchMeetings(undefined, personalListId).then((data) => {
                    if (data.meetings && Array.isArray(data.meetings)) {
                      setArchivedMeetings(data.meetings);
                    }
                  }).catch(() => {});
                }}
                onDeleteMeeting={async (meetingId) => {
                  await deleteMeeting(meetingId);
                  setArchivedMeetings((prev) => {
                    const nextList = prev.filter((m) => m.id !== meetingId && m.meeting_id !== meetingId);
                    if (selectedMeetingId === meetingId) {
                      setSelectedMeetingId(nextList.length > 0 ? nextList[0].id : null);
                    }
                    return nextList;
                  });
                }}
                onProcessInterrupted={(file, notes) => {
                  setSelectedFile(file);
                  if (notes) {
                    setAdditionalMeetingNotes(notes);
                  }
                  setCurrentView("minutes");
                  setStage("Input");
                  handleUnifiedSourceSubmission(file, undefined, notes);
                }}
              />
            )}

            {/* VIEW 3: MINUTES GENERATOR */}
            {currentView === "minutes" && (
              <div ref={notetakerRef} className={`relative flex ${isMeetingWorkspace ? "h-full min-h-0 overflow-hidden" : "min-h-full"} flex-col bg-[#F7F9FC] font-sans text-gray-800`}>
                {!isMeetingWorkspace && <div className="flex flex-col justify-between gap-4 border-b border-slate-200 bg-[#FFFCFB] px-5 py-3 sm:flex-row sm:items-center md:px-7 shrink-0">
                  <div>
                    <h1 className="text-2xl font-serif font-bold text-[#003366] italic">Notetaker Workspace</h1>
                    <p className="text-xs font-bold tracking-wider text-gray-400 uppercase mt-0.5">
                      Turn recordings, audio, documents, or text into structured meeting minutes.
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    {selectedFile && (selectedFile.type.startsWith("video/") || selectedFile.name.includes("echo-video")) && (
                      <button
                        type="button"
                        onClick={() => {
                          const url = URL.createObjectURL(selectedFile);
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = selectedFile.name;
                          document.body.appendChild(a);
                          a.click();
                          setTimeout(() => {
                            URL.revokeObjectURL(url);
                            document.body.removeChild(a);
                          }, 1000);
                        }}
                        className="btn-outline !px-3 !py-2 !text-[10px] flex items-center gap-1.5 border-emerald-600 text-emerald-800 hover:bg-emerald-50 cursor-pointer shadow-2xs font-semibold"
                        title="Download the recorded meeting video file"
                      >
                        <Download size={12} className="text-emerald-700" />
                        <span>Download Video</span>
                      </button>
                    )}
                    {stage === "Input" && (
                      <div className="flex items-center gap-2">
                        {selectedFile && <button type="button" onClick={() => handleUnifiedSourceSubmission()} disabled={isLoading} className="btn-outline !px-3 !py-2 !text-[10px]"><RotateCcw size={12} /> Re-process</button>}
                      </div>
                    )}
                  </div>
                </div>}

                <Stepper 
                  currentStage={stage} 
                  onStageChange={setStage} 
                  isReviewAllowed={isReviewAllowed} 
                  onUpload={() => setSourceTab(sourceTab === "record" ? "source" : "record")} 
                  canUpload={allowedFeatures.includes("notetaker-upload")}
                  onDiscoverTopics={() => setShowDiscoverTopicsModal(true)}
                  discoveredTopicsCount={missedTopics.length}
                  onToggleFullscreen={() => void toggleNotetakerFullscreen()} 
                  isFullscreen={isNotetakerFullscreen}
                  onSaveExport={() => openFinalizeModal("all")}
                />

      {/* STAGE 1: INPUT */}
      <div className={`flex min-h-0 flex-1 ${isMeetingWorkspace ? "h-full overflow-hidden p-2 md:p-2.5" : "p-2.5 md:p-3.5"}`}>
        {stage === "Input" && (
          <div className={`w-full ${sourceTab === "source" ? "grid grid-cols-1 lg:grid-cols-2 gap-4 items-start min-h-full" : "h-full flex flex-col flex-1 min-h-0"}`}>
            
            {/* Left Panel: Meeting Source (Uniform bg-[#FFFCFB] rounded-none card) */}
            <div className={`flex min-h-0 flex-col ${sourceTab === "record" ? "w-full h-full flex-1 overflow-hidden" : "bg-[#FFFCFB] border border-gray-200/90 p-4 shadow-2xs"}`}>
              {sourceTab === "source" && <div className="flex justify-between items-center pb-2.5 mb-3 border-b border-gray-100">
                <span className="font-serif font-bold text-base text-[#003366] italic">Upload or paste existing material</span>
              </div>}
              
              <div className={`flex flex-col flex-1 ${sourceTab === "record" ? "h-full min-h-0" : ""}`}>
                
                {/* TAB 1: MERGED DRAG-AND-DROP UPLOAD & PASTE SOURCE */}
                {sourceTab === "source" && (
                  <div className="flex flex-col gap-3.5">
                    
                    {/* Drag-and-Drop Area (Auto-processes upon drop/selection) */}
                    <div 
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      className={`relative border border-dashed p-4 transition-all flex flex-col items-center justify-center text-center cursor-pointer rounded-none ${
                        isDragging 
                          ? "border-[#003366] bg-[#eef1f6] shadow-xs" 
                          : selectedFile
                            ? "border-green-600/40 bg-green-50/20"
                            : "border-gray-300 bg-[#FFFCFB] hover:border-[#003366]/50 hover:bg-[#FFFCFB]"
                      }`}
                    >
                      <input 
                        type="file" 
                        accept="audio/*,video/mp4,application/pdf,.docx,.doc,.txt,.srt,.vtt,text/plain" 
                        onChange={handleFileSelect} 
                        className="hidden" 
                        id="unified-file-upload" 
                      />

                      {!selectedFile ? (
                        <label htmlFor="unified-file-upload" className="cursor-pointer flex flex-col items-center w-full py-1">
                          <div className="w-9 h-9 rounded-none bg-[#003366]/5 flex items-center justify-center mb-2">
                            {isDragging ? (
                              <ArrowDownCircle size={22} className="text-[#003366] animate-bounce" />
                            ) : (
                              <Upload size={18} className="text-[#003366]" />
                            )}
                          </div>
                          <p className="text-xs font-bold text-[#003366] uppercase tracking-wide mb-0.5">
                            {isDragging ? "Drop your file here to process immediately" : "Drag and drop your meeting file here"}
                          </p>
                          <p className="text-[11px] text-gray-500 mb-2">
                            or <span className="text-[#003366] font-bold underline">Browse files</span> to automatically transcribe & generate
                          </p>
                          <div className="flex flex-wrap justify-center gap-1.5 text-[9px] text-gray-400 uppercase font-semibold">
                            <span className="bg-[#FFFCFB] border border-gray-200 px-1.5 py-0.5">Audio: MP3, WAV, M4A</span>
                            <span className="bg-[#FFFCFB] border border-gray-200 px-1.5 py-0.5">Documents: PDF, Word (.docx)</span>
                            <span className="bg-[#FFFCFB] border border-gray-200 px-1.5 py-0.5">Transcripts: TXT, SRT, VTT</span>
                          </div>
                        </label>
                      ) : (
                        <div className="w-full flex items-center justify-between bg-[#FFFCFB] border border-gray-200 p-2.5 shadow-2xs">
                          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#003366] truncate text-left">
                            <FileCheck size={18} className="text-green-600 shrink-0" />
                            <div className="truncate">
                              <p className="truncate font-bold text-xs text-[#003366]">{selectedFile.name}</p>
                              <p className="text-gray-400 text-[10px]">
                                {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB • Auto-processed
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {(selectedFile.type.startsWith("video/") || selectedFile.name.includes("echo-video")) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const url = URL.createObjectURL(selectedFile);
                                  const a = document.createElement("a");
                                  a.href = url;
                                  a.download = selectedFile.name;
                                  document.body.appendChild(a);
                                  a.click();
                                  setTimeout(() => {
                                    URL.revokeObjectURL(url);
                                    document.body.removeChild(a);
                                  }, 1000);
                                }}
                                className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer px-1.5 py-0.5 flex items-center gap-1"
                                title="Download video file"
                              >
                                <Download size={12} /> Download
                              </button>
                            )}
                            <label htmlFor="unified-file-upload" className="text-[11px] font-bold text-[#003366] hover:underline cursor-pointer px-1.5 py-0.5">
                              Replace
                            </label>
                            <button 
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedFile(null);
                              }}
                              className="text-gray-400 hover:text-red-500 p-1 hover:bg-[#FFFCFB] rounded-none cursor-pointer"
                              title="Remove file"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* OR Divider */}
                    <div className="relative flex items-center justify-center my-0.5">
                      <div className="border-t border-gray-200 w-full"></div>
                      <span className="bg-[#FFFCFB] px-2.5 text-[9px] uppercase font-bold tracking-widest text-gray-400 shrink-0">
                        OR PASTE TRANSCRIPT / TEXT
                      </span>
                      <div className="border-t border-gray-200 w-full"></div>
                    </div>

                    {/* Direct Text Paste Area */}
                    <div className="border border-gray-200 bg-[#FFFCFB] p-3">
                      <div className="flex justify-between items-center mb-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                          Paste Meeting Text / Notes / Transcript
                        </label>
                        {pastedText && (
                          <button 
                            type="button" 
                            onClick={() => setPastedText("")}
                            className="text-[10px] text-gray-400 hover:text-red-500 cursor-pointer"
                          >
                            Clear Text
                          </button>
                        )}
                      </div>
                      <textarea 
                        rows={3}
                        value={pastedText}
                        onChange={(e) => setPastedText(e.target.value)}
                        placeholder="Paste raw transcript, meeting notes, chat logs, or key bullet points directly here..."
                        className="w-full border border-gray-200 p-2 text-xs bg-[#FFFCFB] focus:bg-[#FFFCFB] focus:outline-none focus:border-[#C9AB4C] transition-colors leading-relaxed rounded-none"
                      />
                      {pastedText.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleUnifiedSourceSubmission()}
                          disabled={isLoading}
                          className="mt-2.5 w-full btn-primary !py-1.5 !text-xs flex items-center justify-center gap-1.5 rounded-none cursor-pointer"
                        >
                          <Sparkles size={13} />
                          <span>Process Text & Generate Minutes</span>
                        </button>
                      )}
                    </div>

                  </div>
                )}

                {/* TAB 2: RECORD LIVE (Studio Mode Launcher) */}
                {sourceTab === "record" && (
                  <StudioPanel
                    isOpen
                    embedded
                    recorder={studioRecorder}
                    askEchoEnabled={askEchoEnabled}
                    allowedFeatures={allowedFeatures}
                    mode="fullscreen"
                    onRecordingStart={handleRecordingStart}
                    onRecordingStop={handleRecordingStop}
                    meetingDetails={(
                      <div className="space-y-2 p-2.5">
                          {/* Scheduled meeting picker (set up in the Meetings module) */}
                          <div>
                            <label htmlFor="notetaker-scheduled-meeting" className="block text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-0.5">
                              Scheduled meeting
                            </label>
                            <select
                              id="notetaker-scheduled-meeting"
                              aria-label="Scheduled meeting"
                              value={metadata.meeting_id || ""}
                              onChange={(event) => {
                                const picked = archivedMeetings.find((m) => m.id === event.target.value && m.status === "scheduled");
                                if (!picked) {
                                  setMetadata({ ...metadata, meeting_id: undefined });
                                  return;
                                }
                                const knownVenue = (VENUE_OPTIONS as string[]).includes(picked.location);
                                autoMeetingNameRef.current = null;
                                setMetadata({
                                  ...metadata,
                                  meeting_id: picked.id,
                                  client_name: picked.title,
                                  date: picked.date || metadata.date,
                                  start_time: picked.start_time || metadata.start_time,
                                  end_time: picked.end_time || metadata.end_time,
                                  meeting_type: picked.meeting_type || metadata.meeting_type,
                                  location: knownVenue ? picked.location : "Other / Custom...",
                                  custom_location: knownVenue ? "" : picked.location || "",
                                });
                                // Add the scheduled meeting's attendees (keeps any already entered).
                                setPrimeAttendees((current) => mergeNames(current, picked.attendees_prime));
                                setExternalAttendees((current) => mergeNames(current, picked.attendees_external));
                              }}
                              className="w-full border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:outline-none focus:border-[#C9AB4C]"
                            >
                              <option value="">No scheduled meeting (enter details below)</option>
                              {archivedMeetings
                                .filter((m) => m.status === "scheduled")
                                .map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.title} · {m.date}{m.start_time ? ` ${m.start_time}` : ""}
                                  </option>
                                ))}
                            </select>
                          </div>

                          {/* Row 1: Meeting Name */}
                          <div>
                            <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-0.5">
                              Meeting Name <span className="text-red-600">*</span>
                            </label>
                            <input
                              type="text"
                              value={metadata.client_name || ""}
                              onChange={(event) => {
                                autoMeetingNameRef.current = null;
                                setMetadata({ ...metadata, client_name: event.target.value });
                              }}
                              placeholder="Suggested from transcript after processing"
                              className="w-full border border-slate-200 bg-[#FFFCFB] px-2 py-1 text-xs text-slate-800 outline-none focus:border-[#C9A84C] transition-colors"
                            />
                          </div>

                          {/* Row 2: Date & Venue side-by-side */}
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-0.5">
                                Meeting Date
                              </label>
                              <input
                                type="date"
                                value={metadata.date || ""}
                                onChange={(event) => setMetadata({ ...metadata, date: event.target.value })}
                                className="w-full border border-slate-200 bg-[#FFFCFB] px-2 py-1 text-xs text-slate-800 outline-none focus:border-[#C9A84C] transition-colors"
                              />
                            </div>
                            <div>
                              <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-0.5">
                                Location / Venue
                              </label>
                              <select
                                value={metadata.location || VENUE_OPTIONS[0]}
                                onChange={(event) => setMetadata({ ...metadata, location: event.target.value })}
                                className="w-full border border-slate-200 bg-[#FFFCFB] px-2 py-1 text-xs text-slate-800 outline-none focus:border-[#C9A84C] transition-colors cursor-pointer"
                              >
                                {VENUE_OPTIONS.map((option) => (
                                  <option key={option} value={option}>{option}</option>
                                ))}
                              </select>
                            </div>
                          </div>
                          {metadata.location === "Other / Custom..." && (
                            <input
                              aria-label="Custom venue"
                              value={metadata.custom_location || ""}
                              onChange={(event) => setMetadata({ ...metadata, custom_location: event.target.value })}
                              placeholder="Enter venue or meeting link..."
                              className="w-full border border-[#C9A84C] bg-[#FFFCFB] px-2 py-1 text-xs outline-none"
                            />
                          )}

                          {/* Row 3: Meeting Type */}
                          <div>
                            <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-0.5">
                              Meeting Type
                            </label>
                            <div className="grid grid-cols-3 gap-1 w-full">
                              {(["Internal", "External", "Team"] as const).map((type) => {
                                const isSelected = (metadata.meeting_type || "Internal").toLowerCase() === type.toLowerCase();
                                return (
                                  <button
                                    key={type}
                                    type="button"
                                    onClick={() => setMetadata({ ...metadata, meeting_type: type })}
                                    className={`py-1 px-1.5 text-[11px] font-semibold text-center transition-all cursor-pointer ${
                                      isSelected
                                        ? "bg-[#003366] text-white shadow-2xs"
                                        : "bg-white border border-slate-200 text-slate-600 hover:text-[#003366] hover:border-slate-300"
                                    }`}
                                  >
                                    {type}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Row 4: Time Start & Time End */}
                          <div className="grid grid-cols-2 gap-2 bg-slate-50 border border-slate-200 p-1">
                            <div>
                              <div className="flex items-center justify-between mb-0.5">
                                <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Start Time</label>
                                <span className="text-[8px] text-slate-400 font-medium">Auto on record</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <input
                                  type="time"
                                  value={metadata.start_time || ""}
                                  onChange={(e) => setMetadata({ ...metadata, start_time: e.target.value })}
                                  className="w-full min-w-0 border border-slate-200 bg-white px-1.5 py-0.5 text-xs font-mono font-bold text-[#003366] outline-none focus:border-[#C9A84C]"
                                />
                                {metadata.start_time && (
                                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" title="Start time captured" />
                                )}
                              </div>
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-0.5">
                                <label className="text-[9px] font-bold uppercase tracking-wider text-slate-500">End Time</label>
                                <span className="text-[8px] text-slate-400 font-medium">Auto on stop</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <input
                                  type="time"
                                  value={metadata.end_time || ""}
                                  onChange={(e) => setMetadata({ ...metadata, end_time: e.target.value })}
                                  className="w-full min-w-0 border border-slate-200 bg-white px-1.5 py-0.5 text-xs font-mono font-bold text-[#003366] outline-none focus:border-[#C9A84C]"
                                />
                                {metadata.end_time ? (
                                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" title="End time captured" />
                                ) : (
                                  <span className="text-[9px] text-slate-400 italic shrink-0 whitespace-nowrap">On stop</span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Row 5: Team Attendees */}
                          <div>
                            <label className="block text-[9px] font-bold uppercase tracking-wider text-[#003366] mb-0.5">
                              Team Attendees
                            </label>
                            {primeAttendees.length > 0 && (
                              <div className="flex flex-wrap gap-1 mb-1">
                                {primeAttendees.map((name) => (
                                  <span key={name} className="inline-flex items-center gap-1 bg-[#003366] text-[#c9ab4c] font-bold text-[10px] px-1.5 py-0.5 shadow-2xs">
                                    {name}
                                    <X size={10} onClick={() => removePrimeAttendee(name)} className="cursor-pointer text-white hover:text-red-300" />
                                  </span>
                                ))}
                              </div>
                            )}
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                placeholder="Add team attendee..."
                                value={newPrimeAttendee}
                                onChange={(e) => setNewPrimeAttendee(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    addPrimeAttendee();
                                  }
                                }}
                                className="flex-1 min-w-0 border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-[#003366]"
                              />
                              <button
                                type="button"
                                onClick={addPrimeAttendee}
                                className="shrink-0 border border-[#003366] px-2.5 py-1 text-[11px] font-bold text-[#003366] hover:bg-[#003366] hover:text-white transition-colors cursor-pointer"
                              >
                                ADD
                              </button>
                            </div>
                          </div>

                          {/* Row 6: External Attendees */}
                          <div>
                            <label className="block text-[9px] font-bold uppercase tracking-wider text-[#C9A84C] mb-0.5">
                              External Attendees
                            </label>
                            {externalAttendees.length > 0 && (
                              <div className="flex flex-wrap gap-1 mb-1">
                                {externalAttendees.map((name) => (
                                  <span key={name} className="inline-flex items-center gap-1 bg-[#003366] text-white font-bold text-[10px] px-1.5 py-0.5 shadow-2xs">
                                    {name}
                                    <X size={10} onClick={() => removeExternalAttendee(name)} className="cursor-pointer text-white hover:text-red-300" />
                                  </span>
                                ))}
                              </div>
                            )}
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                placeholder="Add external attendee..."
                                value={newExternalAttendee}
                                onChange={(e) => setNewExternalAttendee(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    addExternalAttendee();
                                  }
                                }}
                                className="flex-1 min-w-0 border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-[#C9A84C]"
                              />
                              <button
                                type="button"
                                onClick={addExternalAttendee}
                                className="shrink-0 border border-[#003366] px-2.5 py-1 text-[11px] font-bold text-[#003366] hover:bg-[#003366] hover:text-white transition-colors cursor-pointer"
                              >
                                ADD
                              </button>
                            </div>
                          </div>

                          {/* Collapsible Routing & Ownership */}
                          <details className="group border border-slate-200 bg-slate-50/40">
                            <summary className="cursor-pointer list-none px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-[#003366] flex items-center justify-between select-none hover:bg-slate-100/50 transition-colors">
                              <span>Routing and ownership</span>
                              <span className="text-[#C9A84C] group-open:rotate-45 transition-transform font-bold text-xs">+</span>
                            </summary>
                            <div className="space-y-1.5 border-t border-slate-200 bg-white p-2">
                              <div className="grid grid-cols-2 gap-1.5">
                                <input aria-label="Department" value={metadata.department || ""} onChange={(event) => setMetadata({ ...metadata, department: event.target.value })} placeholder="Department (e.g. CRD)" className="w-full min-w-0 border border-slate-200 px-2 py-1 text-xs outline-none focus:border-[#C9A84C]" />
                                {!desktopMode && <input aria-label="ClickUp workspace" value={metadata.workspace || ""} onChange={(event) => setMetadata({ ...metadata, workspace: event.target.value })} placeholder="ClickUp workspace" className="w-full min-w-0 border border-slate-200 px-2 py-1 text-xs outline-none focus:border-[#C9A84C]" />}
                              </div>
                              {!desktopMode && <input aria-label="ClickUp space ID" value={metadata.space_id || ""} onChange={(event) => setMetadata({ ...metadata, space_id: event.target.value })} placeholder="ClickUp Space ID" className="w-full border border-slate-200 px-2 py-1 text-xs outline-none focus:border-[#C9A84C]" />}
                              <div className="grid grid-cols-2 gap-1.5">
                                <input aria-label="Prepared by" value={metadata.prepared_by || ""} onChange={(event) => setMetadata({ ...metadata, prepared_by: event.target.value })} placeholder="Prepared by" className="w-full min-w-0 border border-slate-200 px-2 py-1 text-xs outline-none focus:border-[#C9A84C]" />
                                <input aria-label="Confirmed by" value={metadata.confirmed_by || "Client Rep or Lead"} onChange={(event) => setMetadata({ ...metadata, confirmed_by: event.target.value })} placeholder="Confirmed by" className="w-full min-w-0 border border-slate-200 px-2 py-1 text-xs outline-none focus:border-[#C9A84C]" />
                              </div>
                            </div>
                          </details>
                      </div>
                    )}
                    onChangeMode={setStudioMode}
                    onClose={() => setIsStudioOpen(false)}
                    onSendToNotetaker={handleSendToNotetaker}
                    onOpenSource={(page, recordId, url) => {
                      if (page === "meetings") setSelectedMeetingId(recordId);
                      if (["meetings", "notebook", "tasks"].includes(page)) setCurrentView(page === "tasks" ? "notebook" : page as NavView);
                      else if (url) window.open(url, "_blank", "noopener,noreferrer");
                    }}
                  />
                )}

              </div>
            {sourceTab === "source" && (<>
            {/* Meeting Information for uploaded material. Live meeting information sits inside the recording status column. */}
            <div className="bg-[#FFFCFB] border border-gray-200/90 rounded-none p-4 shadow-2xs flex flex-col">
              <div className="flex justify-between items-center pb-2.5 mb-3 border-b border-gray-100">
                <span className="font-serif font-bold text-base text-[#003366] italic">
                  2. Meeting Information
                </span>
                {transcript && (
                  <button onClick={handleGenerateMinutes} className="btn-outline !py-1 !px-2.5 !text-[11px] rounded-none shadow-2xs flex items-center gap-1">
                    <Sparkles size={12} /> Re-Generate
                  </button>
                )}
              </div>

              <div className="space-y-3.5">
                
                {/* Date and Times */}
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Date</label>
                    <input 
                      type="date" 
                      value={metadata.date || ""}
                      onChange={(e) => setMetadata({ ...metadata, date: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#FFFCFB] border border-gray-200 focus:bg-[#FFFCFB] focus:border-[#C9AB4C] outline-none transition-colors rounded-none" 
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Start Time</label>
                    <input 
                      type="time" 
                      value={metadata.start_time || "09:00"}
                      onChange={(e) => setMetadata({ ...metadata, start_time: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#FFFCFB] border border-gray-200 focus:bg-[#FFFCFB] focus:border-[#C9AB4C] outline-none transition-colors rounded-none" 
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">End Time</label>
                    <input 
                      type="time" 
                      value={metadata.end_time || "10:00"}
                      onChange={(e) => setMetadata({ ...metadata, end_time: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#FFFCFB] border border-gray-200 focus:bg-[#FFFCFB] focus:border-[#C9AB4C] outline-none transition-colors rounded-none" 
                    />
                  </div>
                </div>

                {/* Meeting Type & Venue */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Meeting Type</label>
                    <select 
                      value={metadata.meeting_type || "Internal"} 
                      onChange={(e) => setMetadata({ ...metadata, meeting_type: e.target.value })} 
                      className="w-full px-2.5 py-1.5 text-xs bg-[#FFFCFB] border border-gray-200 focus:bg-[#FFFCFB] focus:border-[#C9AB4C] outline-none transition-colors rounded-none cursor-pointer"
                    >
                      <option value="Internal">Internal</option>
                      <option value="External">External</option>
                      <option value="Team">Team Meeting</option>
                      <option value="Client Pitch">Client Pitch</option>
                      <option value="Board Meeting">Board Meeting</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Venue / Location</label>
                    <select 
                      value={metadata.location || VENUE_OPTIONS[0]} 
                      onChange={(e) => setMetadata({ ...metadata, location: e.target.value })} 
                      className="w-full px-2.5 py-1.5 text-xs bg-[#FFFCFB] border border-gray-200 focus:bg-[#FFFCFB] focus:border-[#C9AB4C] outline-none transition-colors rounded-none cursor-pointer"
                    >
                      {VENUE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>

                    {/* Custom Venue Input when Other / Custom... is selected */}
                    {metadata.location === "Other / Custom..." && (
                      <div className="mt-2">
                        <input 
                          type="text" 
                          placeholder="Enter custom venue name or address..."
                          value={metadata.custom_location || ""}
                          onChange={(e) => setMetadata({ ...metadata, custom_location: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs bg-[#FFFCFB] border border-[#c9ab4c] outline-none transition-colors rounded-none"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Meeting name */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Meeting Name</label>
                  <input 
                    type="text" 
                    placeholder="Suggested from transcript after processing"
                    value={metadata.client_name || ""}
                    onChange={(e) => {
                      autoMeetingNameRef.current = null;
                      setMetadata({ ...metadata, client_name: e.target.value });
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-[#FFFCFB] border border-gray-200 focus:bg-[#FFFCFB] focus:border-[#C9AB4C] outline-none transition-colors rounded-none" 
                  />
                </div>

                <div className={`grid grid-cols-1 ${desktopMode ? "md:grid-cols-2" : "md:grid-cols-3"} gap-3 mt-3`}>
                  {!desktopMode && <div><label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">ClickUp Workspace</label><input value={metadata.workspace || ""} onChange={(e) => setMetadata({ ...metadata, workspace: e.target.value })} placeholder="Workspace name" className="w-full px-2.5 py-1.5 text-xs bg-[#FFFCFB] border border-gray-200" /></div>}
                  <div><label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Department</label><input value={metadata.department || ""} onChange={(e) => setMetadata({ ...metadata, department: e.target.value })} placeholder="e.g. CRD or IT" className="w-full px-2.5 py-1.5 text-xs bg-[#FFFCFB] border border-gray-200" /></div>
                  {!desktopMode && <div><label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">ClickUp Space ID</label><input value={metadata.space_id || ""} onChange={(e) => setMetadata({ ...metadata, space_id: e.target.value })} placeholder="Required for archive" className="w-full px-2.5 py-1.5 text-xs bg-[#FFFCFB] border border-gray-200" /></div>}
                </div>

                {/* Team Attendees & External Attendees */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  
                  {/* Team Attendees */}
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                      Team Attendees
                    </label>
                    <div className="flex flex-wrap gap-1.5 p-2 bg-[#FFFCFB] border border-gray-200 min-h-[36px] items-center">
                      {primeAttendees.map((name) => (
                        <span key={name} className="bg-[#003366] text-[#c9ab4c] font-bold text-[11px] tracking-wider px-2 py-0.5 rounded-none flex items-center gap-1 shadow-2xs">
                          {name}
                          <X 
                            size={11} 
                            onClick={() => removePrimeAttendee(name)} 
                            className="cursor-pointer text-white hover:text-red-300" 
                          />
                        </span>
                      ))}
                      <div className="flex items-center gap-1">
                        <input 
                          type="text" 
                          placeholder="+ Add Name"
                          value={newPrimeAttendee}
                          onChange={(e) => setNewPrimeAttendee(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addPrimeAttendee();
                            }
                          }}
                          className="text-[11px] py-0.5 px-1.5 border border-dashed border-gray-300 focus:outline-none focus:border-[#003366] w-20 bg-[#FFFCFB]"
                        />
                        <button type="button" onClick={addPrimeAttendee} className="text-xs text-[#003366] hover:bg-gray-200 p-0.5">
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* External Attendees */}
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                      External Attendees
                    </label>
                    <div className="flex flex-wrap gap-1.5 p-2 bg-[#FFFCFB] border border-gray-200 min-h-[36px] items-center">
                      {externalAttendees.map((name) => (
                        <span key={name} className="bg-[#003366] text-white font-bold text-[11px] tracking-wider px-2 py-0.5 rounded-none flex items-center gap-1 shadow-2xs">
                          {name}
                          <X 
                            size={11} 
                            onClick={() => removeExternalAttendee(name)} 
                            className="cursor-pointer text-white hover:text-red-300" 
                          />
                        </span>
                      ))}
                      <div className="flex items-center gap-1">
                        <input 
                          type="text" 
                          placeholder="+ Add Name"
                          value={newExternalAttendee}
                          onChange={(e) => setNewExternalAttendee(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addExternalAttendee();
                            }
                          }}
                          className="text-[11px] py-0.5 px-1.5 border border-dashed border-gray-300 focus:outline-none focus:border-[#003366] w-20 bg-[#FFFCFB]"
                        />
                        <button type="button" onClick={addExternalAttendee} className="text-xs text-[#003366] hover:bg-gray-200 p-0.5">
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>
                  </div>

                </div>

                {/* Prepared By & Confirmed By */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Prepared By</label>
                    <input 
                      type="text" 
                      value={metadata.prepared_by || ""}
                      onChange={(e) => setMetadata({ ...metadata, prepared_by: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#FFFCFB] border border-gray-200 focus:bg-[#FFFCFB] focus:border-[#C9AB4C] outline-none transition-colors rounded-none" 
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Confirmed By</label>
                    <input 
                      type="text" 
                      value={metadata.confirmed_by || "Client Rep or Lead"}
                      onChange={(e) => setMetadata({ ...metadata, confirmed_by: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#FFFCFB] border border-gray-200 focus:bg-[#FFFCFB] focus:border-[#C9AB4C] outline-none transition-colors rounded-none" 
                    />
                  </div>
                </div>

              </div>
            </div>
            </>)}

            </div>

          </div>
        )}

        {/* STAGE 2: REVIEW (FULL WIDTH DISCUSSION POINTS MATRIX & ACTIONS) */}
        {stage === "Review" && (
          <div className="flex flex-col gap-5 w-full">

            <MeetingWorkspaceTabs value={reviewTab} onChange={setReviewTab} />

            {reviewTab === "summary" ? (
              <MeetingSummaryEditor
                summary={meetingSummary}
                bottomLine={meetingBottomLine}
                onChange={(summary, bottomLine) => { setMeetingSummary(summary); setMeetingBottomLine(bottomLine); }}
                notes={additionalMeetingNotes}
                transcript={transcript}
              />
            ) : reviewTab === "transcript" ? (
              /* TRANSCRIPT TAB */
              <div className="border border-gray-200 bg-[#FFFCFB] p-5 shadow-2xs rounded-none space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                  <div>
                    <h3 className="text-lg font-serif text-[#003366] italic">Full Raw Transcript</h3>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Spoken dialogue and speaker turns captured during the recording session.
                    </p>
                  </div>
                  {transcript && (
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(transcript);
                        setCopiedTranscript(true);
                        setTimeout(() => setCopiedTranscript(false), 2000);
                      }}
                      className="btn-outline !py-1 !px-2.5 !text-[11px] rounded-none flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedTranscript ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                      <span>{copiedTranscript ? "Copied" : "Copy Transcript"}</span>
                    </button>
                  )}
                </div>
                {transcript?.trim() ? (
                  <AutoResizeTextarea
                    rows={12}
                    className="w-full text-xs font-mono text-gray-700 bg-[#FFFCFB] border border-gray-200 rounded-none p-3.5 focus:outline-none focus:border-[#C9AB4C] leading-relaxed min-h-[300px]"
                    value={transcript}
                    onChange={(e) => setTranscript(e.target.value)}
                    placeholder="Full raw transcript text..."
                  />
                ) : (
                  <div className="border border-dashed border-slate-300 bg-white/60 p-8 text-center">
                    <FileText size={22} className="mx-auto text-[#003366]" />
                    <p className="mt-2 text-sm font-medium text-slate-600">No transcript available</p>
                    <p className="mt-1 text-xs text-slate-400">Audio recordings or uploaded transcripts appear here.</p>
                  </div>
                )}
              </div>
            ) : reviewTab === "notes" ? (
              /* MEETING NOTES TAB */
              <div className="border border-gray-200 bg-[#FFFCFB] p-5 shadow-2xs rounded-none space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                  <div>
                    <h3 className="text-lg font-serif text-[#003366] italic">Meeting Notes</h3>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Notes captured in the workspace during the meeting session.
                    </p>
                  </div>
                </div>

                {/* Timestamped Notes Preview */}
                {(() => {
                  const rawNotes = additionalMeetingNotes || "";
                  const lines = rawNotes.split("\n").map((l) => l.trim()).filter(Boolean);
                  if (lines.length === 0) {
                    return (
                      <div className="border border-dashed border-slate-300 bg-white/60 p-8 text-center">
                        <MessageCircle size={22} className="mx-auto text-[#003366]" />
                        <p className="mt-2 text-sm font-medium text-slate-600">No meeting notes recorded</p>
                        <p className="mt-1 text-xs text-slate-400">Notes captured in the workspace stay linked to the meeting time.</p>
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                      {lines.map((line, idx) => {
                        const match = line.match(/^(\[\d{2}:\d{2}(?::\d{2})?\])\s*(.*)$/);
                        const noteText = match ? match[2] : line;
                        return (
                          <div key={idx} className="flex items-start gap-2.5 border border-slate-200 bg-white p-3 shadow-2xs">
                            <span className="text-xs text-slate-700 flex-1 leading-relaxed break-words">
                              {noteText}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            ) : reviewTab === "actions" ? (
              <div className="border border-gray-200 bg-[#FFFCFB] p-5 shadow-2xs rounded-none space-y-3">
                <h3 className="text-lg font-serif text-[#003366] italic">Action Items</h3>
                <MeetingActionItemsTable
                  items={actionItems.map((action) => {
                    const source = momItems.find((item) => String(item.id) === String(action.discussion_point_id));
                    return {
                    id: String(action.id),
                    discussionPointId: String(action.discussion_point_id),
                    discussionPointTitle: source?.topic_title || source?.topic || "Discussion removed",
                    discussionPoint: source?.discussion_point || "",
                    actionPlan: action.action_plan,
                    targetDate: action.target_date,
                    personInCharge: action.person_in_charge,
                    assigneeId: action.assignee_id,
                    assigneeIds: action.assignee_ids || (action.assignee_id ? [action.assignee_id] : []),
                    };
                  })}
                  members={meetingAssignees}
                  onChange={(id, field, value, assigneeIds) => {
                    const fields = { actionPlan: "action_plan", targetDate: "target_date", personInCharge: "person_in_charge" } as const;
                    setActionItems((current) => current.map((action) => String(action.id) === id ? { ...action, [fields[field]]: value, ...(field === "personInCharge" ? { assignee_ids: assigneeIds || [], assignee_id: assigneeIds?.[0] } : {}) } : action));
                  }}
                />
              </div>
            ) : (
              <>
            {/* EXECUTIVE MINUTES MATRIX */}
            <div className="border border-[#003366]/20 bg-[#FFFCFB] shadow-2xs overflow-hidden rounded-none">
              
              {/* Header */}
              <div className="bg-[#003366] text-white px-5 py-3.5 flex justify-between items-center">
                <div className="flex items-center gap-2.5">
                  <div className="w-2 h-2 bg-[#c9ab4c]"></div>
                  <span className="text-xs font-bold uppercase tracking-[0.2em]">
                    Discussion Points
                  </span>
                </div>
                <span className="text-[11px] text-gray-300 font-semibold tracking-wider uppercase">
                  {momItems.length} {momItems.length === 1 ? "Topic" : "Topics"}
                </span>
              </div>

              {/* Discussion Cards Container */}
              <div className="p-4 bg-[#FFFCFB] space-y-4">
                {momItems.length === 0 ? (
                  <div className="border border-gray-200 bg-[#FFFCFB] p-10 text-center">
                    <p className="mb-3 text-xs text-gray-500">No minutes items generated yet.</p>
                    <button onClick={addRow} className="btn-primary !text-xs !py-1.5 !px-3 rounded-none cursor-pointer">
                      <Plus size={13} className="mr-1 inline" /> Add First Topic Manually
                    </button>
                  </div>
                ) : momItems.map((item, idx) => (
                  <MeetingDiscussionCard
                    key={String(item.id ?? idx)}
                    title={item.topic_title || item.topic || ""}
                    discussionPoint={item.discussion_point || ""}
                    evidenceQuote={item.evidence_quote || ""}
                    category={item.category}
                    importance={item.importance}
                    whyItMatters={item.why_it_matters || ""}
                    actionCount={actionItems.filter((action) => String(action.discussion_point_id) === String(item.id)).length}
                    onAddAction={() => addActionItem(item)}
                    onTitleChange={(value) => {
                      const nextItems = [...momItems];
                      nextItems[idx].topic_title = value;
                      setMomItems(nextItems);
                    }}
                    onDiscussionPointChange={(value) => {
                      const nextItems = [...momItems];
                      nextItems[idx].discussion_point = value;
                      setMomItems(nextItems);
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-2">
                      <span className="text-[10px] font-mono text-gray-400">Topic #{idx + 1}</span>
                      <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => moveRow(idx, -1)} disabled={idx === 0} title="Move topic up" className="border border-gray-200 p-1 text-gray-500 transition-colors hover:bg-[#003366] hover:text-white disabled:pointer-events-none disabled:opacity-30"><ChevronUp size={13} /></button>
                        <button type="button" onClick={() => moveRow(idx, 1)} disabled={idx === momItems.length - 1} title="Move topic down" className="border border-gray-200 p-1 text-gray-500 transition-colors hover:bg-[#003366] hover:text-white disabled:pointer-events-none disabled:opacity-30"><ChevronDown size={13} /></button>
                        <button type="button" onClick={() => removeRow(idx)} title="Remove topic" className="border border-gray-200 p-1 text-gray-400 transition-colors hover:border-red-500 hover:bg-red-500 hover:text-white"><X size={13} /></button>
                      </div>
                    </div>
                  </MeetingDiscussionCard>
                ))}
              </div>
              {/* Table / Card List Footer */}
              <div className="p-3.5 bg-[#FFFCFB] border-t border-gray-200 flex items-center gap-2">
                <button onClick={addRow} className="btn-primary !py-2 !px-4 text-xs rounded-none cursor-pointer">
                  <Plus size={14} className="inline mr-1.5 -mt-0.5" /> Add Topic
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!transcript?.trim()) {
                      alert("No transcript available to discover topics from.");
                      return;
                    }
                    setShowDiscoverTopicsModal(true);
                    if (missedTopics.length === 0) {
                      void discoverTopics("");
                    }
                  }}
                  className="btn-outline !py-2 !px-4 text-xs flex items-center gap-1.5 rounded-none text-[#003366] hover:bg-[#003366] hover:text-white transition-colors cursor-pointer"
                >
                  <Sparkles size={14} className="text-[#c9ab4c]" />
                  <span>Discover Topics</span>
                </button>
              </div>

            </div>

            {/* Other Discussions */}
            <div className="border border-gray-200 bg-[#FFFCFB] p-5 shadow-2xs rounded-none">
              <h3 className="text-lg font-serif text-[#003366] italic mb-1.5">Other Discussions & Peripheral Notes</h3>
              <p className="text-[11px] text-gray-500 mb-3">
                Summary of housekeeping topics, general announcements, administrative items, and non-action discussions.
              </p>
              <textarea 
                className="w-full border border-gray-200 p-3 text-xs bg-[#FFFCFB] focus:bg-[#FFFCFB] min-h-[100px] focus:outline-none focus:border-[#C9AB4C] transition-colors leading-relaxed shadow-2xs rounded-none" 
                value={otherDiscussions}
                onChange={(e) => setOtherDiscussions(e.target.value)}
                placeholder="Summary paragraph of all general discussions and administrative updates..."
              />
            </div>
            </>
            )}

          </div>
        )}

              </div>
            </div>
          )}
          </div>
            </>
          )}
        </main>
      </div>
      </div>

      <WorkbenchStatusBar updateState={updateState} onOpenUpdates={openUpdateDialog} />
      <EventReminderCenter onOpenDashboard={() => handleSelectView("dashboard")} />
      <DesktopUpdateDialog
        open={isUpdateDialogOpen}
        state={updateState}
        onClose={() => setIsUpdateDialogOpen(false)}
        onCheck={() => void checkForUpdates()}
        onInstall={() => void installUpdate()}
      />

            {/* Discover & Search Topics Modal */}
      <DiscoverTopicsModal
        isOpen={showDiscoverTopicsModal}
        onClose={() => setShowDiscoverTopicsModal(false)}
        missedTopics={missedTopics}
        isDiscoveringTopics={isDiscoveringTopics}
        autoDiscoverEnabled={autoDiscoverEnabled}
        onToggleAutoDiscover={() => setAutoDiscoverEnabled(!autoDiscoverEnabled)}
        topicQuery={topicQuery}
        onTopicQueryChange={setTopicQuery}
        onDiscoverTopics={discoverTopics}
        onAddTopic={addMissedTopic}
        onAddAction={addMissedAction}
        onAddAllActions={addAllMissedActions}
        onAddAllTopics={addAllMissedTopics}
        onDismissTopic={dismissMissedTopic}
        transcript={transcript}
      />

      {/* Universal Slide-Over AI Assistant Drawer */}
      {askEchoEnabled && allowedFeatures.includes("ask-echo") && <UniversalEchoDrawer
        isOpen={isUniversalEchoOpen}
        onClose={() => setIsUniversalEchoOpen(false)}
        meetings={archivedMeetings}
        onOpenSource={(page, recordId, url) => {
          if (page === "meetings") setSelectedMeetingId(recordId);
          if (["meetings", "notebook", "tasks"].includes(page)) setCurrentView(page === "tasks" ? "notebook" : page as NavView);
          else if (url) window.open(url, "_blank", "noopener,noreferrer");
          setIsUniversalEchoOpen(false);
        }}
      />}

    </div>
  );
}

