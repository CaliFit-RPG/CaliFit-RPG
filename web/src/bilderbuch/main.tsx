import { render } from "preact";
import { Probe } from "./screen";
import "./probe.css";

const root = document.getElementById("app");
if (root) {
  render(<Probe />, root);
}
