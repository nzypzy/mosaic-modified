/** A topic Claude found in a transcript (Meetings → Discover topics). */
export interface DiscoveredTopicItem {
  topic_title: string;
  discussion_point: string;
  evidence_quote: string;
  action_plan: string;
  indicative_delivery_date: string;
  person_in_charge: string;
  confidence: "High" | "Medium" | "Low";
}
