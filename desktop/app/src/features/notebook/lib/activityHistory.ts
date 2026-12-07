/** Daily Log activity history (web version with ClickUp; the desktop app passes none). */
export type CategoryKey = "client" | "admin" | "adhoc" | "meetings";

export interface NotebookActivityHistoryEntry {
  id: string;
  name: string;
  date: string;
  url: string;
  member: { id: string; name: string };
  categories: Record<CategoryKey, string>;
}

export interface NotebookActivityHistory {
  start: string;
  end: string;
  isCurrentUser: boolean;
  isFresh: boolean;
  entries: NotebookActivityHistoryEntry[];
}
