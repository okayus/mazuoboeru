import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { FatalScreen } from "./FatalScreen";
import "./index.css";

const root = createRoot(document.getElementById("root")!, {
  // The app has no error boundary, so every error thrown while rendering or in an
  // effect reaches this handler, after React 19 has unmounted the whole tree. This
  // handler replaces the default one, which calls reportError: that call is what
  // puts the error on the console and in the window "error" event.
  onUncaughtError(error) {
    reportError(error);
    root.render(<FatalScreen />);
  },
});

root.render(
  <StrictMode>
    <App />
  </StrictMode>,
);
