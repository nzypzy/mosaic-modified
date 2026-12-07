import AppShell from "@/components/AppShell";

/**
 * Every module page (Dashboard, Notebook, Meetings, IT Projects, …) shares this layout, so the app shell is
 * created once and stays mounted while you move between modules: no reload, no flicker. The shell picks the
 * module from the URL; the pages themselves render nothing.
 */
export default function ShellLayout({ children }: { children: React.ReactNode }) {
  return <>
    <AppShell />
    {children}
  </>;
}
