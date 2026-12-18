// Loaded first in the widget's <head> (served as /openai.js): installs window.openai, which the sandbox frame (same
// origin, the widget's parent) builds and keeps current.
window.openai = window.parent.mockOpenAI!(window)
