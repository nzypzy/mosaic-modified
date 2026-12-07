import { describe, expect, it } from "vitest";
import { createBAProject, normalizeBAState } from "./business-analysis";
import { findingCounts, parseAmount, quotationComparison, reportContent, reportSheets, reportTemplatesFor } from "./projectReports";

function laptops() {
  const project = createBAProject("Laptops", "procurement");
  project.brief = { ...project.brief, objective: "40 laptops for new hires", sponsor: "HR", targetDate: "2027-01-31" };
  project.procurementItems = [{ id: "ITEM-001", item: "Laptop", specs: "16 GB RAM, 512 GB SSD", quantity: "40", unit: "pcs", estimatedCost: "₱1,200,000", notes: "" }];
  project.quotations = [
    { id: "QUO-001", vendor: "Vendor B", amount: "₱1.3M", reference: "Q-22", date: "", delivery: "2 weeks", warranty: "1 year", chosen: "Yes", notes: "" },
    { id: "QUO-002", vendor: "Vendor A", amount: "₱1,150,000", reference: "", date: "", delivery: "", warranty: "", chosen: "", notes: "" },
    { id: "QUO-003", vendor: "Vendor C", amount: "TBA", reference: "", date: "", delivery: "", warranty: "", chosen: "", notes: "" },
  ];
  return project;
}

describe("project reports", () => {
  it("offers each type its own reports", () => {
    expect(reportTemplatesFor("procurement")).toContain("Quotation Comparison");
    expect(reportTemplatesFor("governance")).toContain("Assessment Findings Report");
    expect(reportTemplatesFor("general")).toEqual(["Project Charter", "Status Report", "Project Closure Report"]);
  });

  it("reads amounts and lists quotations cheapest first", () => {
    expect(parseAmount("₱1,250,000.50")).toBe(1250000.5);
    expect(parseAmount("1.5M")).toBe(1_500_000);
    expect(parseAmount("PHP 12k")).toBe(12_000);
    expect(Number.isNaN(parseAmount("TBA"))).toBe(true);
    expect(quotationComparison(laptops().quotations).map((quote) => quote.vendor)).toEqual(["Vendor A", "Vendor B", "Vendor C"]);
  });

  it("writes the quotation comparison and flags a chosen vendor that is not the lowest", () => {
    const text = reportContent("Quotation Comparison", laptops(), "Dec 7, 2026");
    expect(text).toContain("1. Vendor A: ₱1,150,000");
    expect(text).toContain("Vendor B: ₱1.3M  ← chosen");
    expect(text).toContain("Not the lowest quotation (Vendor A at ₱1,150,000)");
    expect(text).toContain("Laptop: 40 pcs");
  });

  it("writes the purchase request from the brief and items, with sign-off", () => {
    const text = reportContent("Purchase Request", laptops());
    expect(text).toContain("Requested by: HR");
    expect(text).toContain("40 laptops for new hires");
    expect(text).toContain("Needed by: 2027-01-31");
    expect(text).toContain("Sign-off");
  });

  it("counts governance findings and orders them by risk", () => {
    const project = createBAProject("Access policy", "governance");
    project.findings = [
      { id: "FIND-001", finding: "No MFA on VPN", control: "Enable MFA", risk: "Low", owner: "Alex", dueDate: "2020-01-01", status: "Open", notes: "" },
      { id: "FIND-002", finding: "Shared admin accounts", control: "", risk: "High", owner: "", dueDate: "", status: "In progress", notes: "" },
      { id: "FIND-003", finding: "Old policy", control: "", risk: "Medium", owner: "", dueDate: "", status: "Closed", notes: "" },
    ];
    expect(findingCounts(project)).toEqual({ total: 3, open: 2, high: 1, overdue: 1, closed: 1 });
    const text = reportContent("Assessment Findings Report", project);
    expect(text.indexOf("Shared admin accounts")).toBeLessThan(text.indexOf("No MFA on VPN"));
    expect(text).toContain("3 finding(s): 2 open (1 high risk), 1 closed, 1 overdue.");
  });

  it("exports the type's own sheets and timeline", () => {
    const names = reportSheets(laptops()).map((sheet) => sheet.name);
    expect(names).toEqual(["Summary", "Brief", "Items", "Quotations", "Tasks", "Timeline", "Updates"]);
    expect(reportSheets(laptops()).find((sheet) => sheet.name === "Timeline")?.rows[0].phase).toBe("Request & specs");
    expect(reportSheets(createBAProject("Policy", "governance")).map((sheet) => sheet.name)).toContain("Findings");
  });

  it("keeps items, quotations and findings through save and load", () => {
    const [loaded] = normalizeBAState(JSON.parse(JSON.stringify({ projects: [laptops()] }))).projects;
    expect(loaded.procurementItems[0]).toMatchObject({ item: "Laptop", quantity: "40" });
    expect(loaded.quotations.map((quote) => quote.vendor)).toEqual(["Vendor B", "Vendor A", "Vendor C"]);
    expect(loaded.findings).toEqual([]);
  });
});
