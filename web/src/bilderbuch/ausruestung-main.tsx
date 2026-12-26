import { render } from "preact";
import { AusruestungSheet } from "./ausruestung-sheet";
import "./ausruestung-sheet.css";

const root = document.getElementById("app");
if (root) {
  render(<AusruestungSheet />, root);
}
