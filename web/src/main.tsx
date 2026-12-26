import "./boot/fragment";
import { render } from "preact";
import { App } from "./ui/App";
import { registerServiceWorker } from "./sw-register";
import "./ui/app.css";

render(<App />, document.getElementById("app")!);
void registerServiceWorker();