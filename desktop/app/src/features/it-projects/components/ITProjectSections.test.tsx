// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ITProjectSections } from "./ITProjectSections";
import { createBAProject, DEFAULT_BA_COLUMN_WIDTHS } from "../lib/business-analysis";
import type { BAProject, BAProjectTemplate } from "../types/business-analysis";

afterEach(cleanup);

function Harness({ template }: { template: BAProjectTemplate }) {
  const [project, setProject] = useState<BAProject>(() => createBAProject("Test project", template));
  return <ITProjectSections
    project={project}
    updateProject={(updater) => setProject((current) => updater(current))}
    updateRequirement={() => {}}
    addRequirement={() => {}}
    onRequestDeleteRequirement={() => {}}
    onViewRequirement={() => {}}
    reports={() => <p>Reports content</p>}
    renderRequirementCard={() => null}
    tableColumnWidths={DEFAULT_BA_COLUMN_WIDTHS}
    resizeColumn={() => {}}
    filterCategory="All categories"
    filterPriority="All priorities"
    onFilterCategoryChange={() => {}}
    onFilterPriorityChange={() => {}}
  />;
}

const tabNames = () => screen.getAllByRole("tab").map((tab) => tab.textContent);

describe("IT project sections by project type", () => {
  it("General projects show Overview, Tasks and Reports with the general timeline", () => {
    render(<Harness template="general" />);
    expect(tabNames()).toEqual(["Overview", "Updates", "Tasks", "RAID & decisions", "Related", "Reports"]);
    expect(screen.getByText("Initiation")).toBeDefined();
    expect(screen.queryByText("Discovery & Elicitation")).toBeNull();
  });

  it("Development projects keep the full delivery layout", () => {
    render(<Harness template="dev" />);
    expect(tabNames()).toEqual(["Dashboard", "Updates", "Product Backlog", "Sprint Backlog", "RTM", "System Design and Architecture", "End to End Process", "Deployment", "RAID & decisions", "Related", "Reports"]);
    expect(screen.getByText("Discovery & Elicitation")).toBeDefined();
  });

  it("adds a General task with owner, due date and status fields", () => {
    render(<Harness template="general" />);
    fireEvent.click(screen.getByRole("tab", { name: "Tasks" }));
    fireEvent.click(screen.getAllByText("Add item")[0]);
    expect(screen.getByLabelText("TASK-001 Task")).toBeDefined();
    expect(screen.getByLabelText("TASK-001 Owner")).toBeDefined();
    expect((screen.getByLabelText("TASK-001 Due date") as HTMLInputElement).type).toBe("date");
    expect(screen.getByLabelText("TASK-001 Status")).toBeDefined();
  });

  it("Procurement projects add items and quotations, with a cheapest-first summary", () => {
    render(<Harness template="procurement" />);
    expect(tabNames()).toEqual(["Overview", "Updates", "Items & quotations", "Tasks", "RAID & decisions", "Related", "Reports"]);
    fireEvent.click(screen.getByRole("tab", { name: "Items & quotations" }));
    fireEvent.click(screen.getByRole("button", { name: /Add quotation/ }));
    fireEvent.click(screen.getByRole("button", { name: /Add quotation/ }));
    fireEvent.change(screen.getByLabelText("QUO-001 Vendor"), { target: { value: "Vendor B" } });
    fireEvent.change(screen.getByLabelText("QUO-001 Amount"), { target: { value: "₱1.3M" } });
    fireEvent.change(screen.getByLabelText("QUO-002 Vendor"), { target: { value: "Vendor A" } });
    fireEvent.change(screen.getByLabelText("QUO-002 Amount"), { target: { value: "₱1,150,000" } });
    fireEvent.change(screen.getByLabelText("QUO-001 Chosen"), { target: { value: "Yes" } });
    expect(screen.getByLabelText("Quotation summary").textContent).toBe("Lowest: Vendor A at ₱1,150,000 · highest: Vendor B at ₱1.3M · chosen: Vendor B");
    fireEvent.click(screen.getAllByRole("button", { name: /Add item/ })[0]);
    expect(screen.getByLabelText("ITEM-001 Item")).toBeDefined();
  });

  it("IT Governance projects track findings with risk and status", () => {
    render(<Harness template="governance" />);
    expect(tabNames()).toEqual(["Overview", "Updates", "Findings", "Tasks", "RAID & decisions", "Related", "Reports"]);
    fireEvent.click(screen.getByRole("tab", { name: "Findings" }));
    fireEvent.click(screen.getAllByRole("button", { name: /Add finding|Add item/ })[0]);
    fireEvent.change(screen.getByLabelText("FIND-001 Risk"), { target: { value: "High" } });
    fireEvent.change(screen.getByLabelText("FIND-001 Status"), { target: { value: "Open" } });
    fireEvent.click(screen.getByRole("tab", { name: "Overview" }));
    expect(screen.getByText("High risk open").nextElementSibling?.textContent).toBe("1");
  });

  it("keeps a RAID log of risks, issues and decisions", () => {
    render(<Harness template="general" />);
    fireEvent.click(screen.getByRole("tab", { name: "RAID & decisions" }));
    fireEvent.click(screen.getAllByRole("button", { name: /Add entry|Add item/ })[0]);
    fireEvent.change(screen.getByLabelText("RAID-001 Type"), { target: { value: "Decision" } });
    fireEvent.change(screen.getByLabelText("RAID-001 Description"), { target: { value: "Buy from Vendor B" } });
    expect((screen.getByLabelText("RAID-001 Type") as HTMLSelectElement).value).toBe("Decision");
  });
});
