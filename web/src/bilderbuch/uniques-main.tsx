import { render } from "preact";
import { UniquesSheet } from "./uniques-sheet";

const root = document.getElementById("app");
if (root) {
  render(<UniquesSheet />, root);
}
