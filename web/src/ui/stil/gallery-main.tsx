import { render } from "preact";
import { StilGallery } from "./gallery";
import "../app.css";
import "./gallery.css";

const root = document.getElementById("app");
if (root) {
  render(<StilGallery />, root);
}
