import { render } from "preact";
import { MonsterSheet } from "./monster-sheet";
import "./bilderbuch.css";
import "./monster-sheet.css";

const root = document.getElementById("app");
if (root) {
  render(<MonsterSheet />, root);
}
