import { render } from "preact";
import { SkillsSheet } from "./skills-sheet";

const root = document.getElementById("app");
if (root) {
  render(<SkillsSheet />, root);
}
